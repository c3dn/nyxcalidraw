import { type BetterAuthOptions, betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { tanstackStartCookies } from "better-auth/tanstack-start"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { env } from "@/env"
import {
  mayJoinWithSso,
  socialProviders,
  ssoPlugins,
} from "@/features/auth/sso"
import { rooms } from "@/features/collab/room-registry"
import { evictSessions, evictUser } from "@/features/collab/room-session"

type DynamicBaseURL = Exclude<NonNullable<BetterAuthOptions["baseURL"]>, string>

// Each PR preview has its own host (42.draw.example.com), so its base URL
// comes from each request, limited to PREVIEW_HOSTS. A fixed one would also
// let a production BASE_URL copied into the preview take effect. Localhost
// covers `pnpm dev:preview`.
const previewBaseURL: DynamicBaseURL = {
  allowedHosts: [
    ...env.PREVIEW_HOSTS,
    "localhost",
    "localhost:*",
    "127.0.0.1",
    "127.0.0.1:*",
  ],
  protocol: "auto",
}

export const auth = betterAuth({
  // Public origin when behind a reverse proxy; better-auth infers from the
  // request when unset.
  baseURL: env.PREVIEW_MODE ? previewBaseURL : env.BASE_URL,
  // Sign-in also works from these pages. Each origin keeps its own cookie.
  trustedOrigins: env.TRUSTED_ORIGINS,
  // Read from env.ts, which gives preview a default.
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders,
  // SSO is redirect-only. The first three hand a session holder the IdP's
  // tokens, which outlive revoking that session. /update-user would let a
  // member set any `image` for every viewer's browser to load; the app
  // changes names through its own server fn.
  disabledPaths: [
    "/get-access-token",
    "/refresh-token",
    "/account-info",
    "/update-user",
  ],
  account: {
    accountLinking: {
      // Password members never verify their email (no SMTP). The provider's
      // verified email proves the match instead.
      requireLocalEmailVerified: false,
      // Entra seldom sends email_verified. One tenant, whose admin sets
      // the emails, makes them safe to match.
      trustedProviders: ["microsoft"],
    },
  },
  databaseHooks: {
    account: {
      create: {
        // A new SSO link proves who owns the email now. Older ways in did
        // not: an invitee could type a colleague's address, or a member could
        // change to it with an SSO link kept. So linking SSO ends the
        // password, other SSO links, all sessions, access tokens and OAuth
        // apps, before the SSO session is made. An admin reset link gives a
        // password back.
        // After the insert: a failed insert keeps the old login, and of two
        // links racing to one account, the later cleanup removes the other.
        after: async (account, ctx) => {
          if (account.providerId === "credential" || !ctx) return
          const { internalAdapter } = ctx.context
          const others = (
            await internalAdapter.findAccounts(account.userId)
          ).filter((row) => row.id !== account.id)
          if (others.length === 0) return
          for (const row of others) await internalAdapter.deleteAccount(row.id)
          await internalAdapter.deleteUserSessions(account.userId)
          await db
            .delete(schema.accessTokens)
            .where(eq(schema.accessTokens.userId, account.userId))
          await db
            .delete(schema.oauthGrants)
            .where(eq(schema.oauthGrants.userId, account.userId))
          // Open sockets checked the session only when they joined.
          await evictUser(rooms, account.userId)
        },
      },
    },
    user: {
      update: {
        // SSO sign-in overrides the user with the IdP's profile (see sso.ts)
        // to refresh the photo as well as IdP-managed role and Team access.
        // Name and email stay the member's own.
        before: async (user, ctx) => {
          if (!ctx?.path.includes("/callback/")) return
          const keep = new Set(["image", "role", "canAccessTeam"])
          for (const key of Object.keys(user)) {
            if (!keep.has(key)) delete user[key as keyof typeof user]
          }
          if ("image" in user) user.image ??= null
        },
      },
    },
    session: {
      delete: {
        // Every session Better Auth deletes: sign-out, revoke, password
        // change. Open sockets checked the session only when they joined.
        after: (session) => evictSessions(rooms, new Set([session.id])),
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Registration is invite-only. Accounts are created server-side via
      // registerWithInvite/setupAdmin, which call auth.api.signUpEmail
      // directly (no ctx.request). Block the public HTTP endpoint, which
      // would otherwise let anyone self-register past the invite check.
      if (ctx.path === "/sign-up/email" && ctx.request) {
        throw new APIError("FORBIDDEN", {
          message: "Sign-up is invite-only",
        })
      }
      if (env.OIDC_ONLY && ctx.path === "/sign-in/email" && ctx.request) {
        throw new APIError("FORBIDDEN", {
          message: "Password sign-in is disabled",
        })
      }
      // The app signs in with the redirect flow only. The ID token branch
      // lets generic OIDC take the identity from a caller's access token.
      if (
        (ctx.path === "/sign-in/social" || ctx.path === "/link-social") &&
        ctx.body?.idToken
      ) {
        throw new APIError("FORBIDDEN", {
          message: "ID token sign-in is disabled",
        })
      }
    }),
  },
  // No cookie cache: every request reads the session row, so a deleted or
  // signed-out member loses access at once.
  user: {
    // Every new account and SSO link passes here. Email sign-ups come only
    // from the invite and setup server functions (see the hook above). Any
    // other new account comes from SSO and must pass the domain rule.
    validateUserInfo: async ({ user, source }, ctx) => {
      // /link-social checks the email from when the link began. Check the
      // current one too, or a link begun before an email change would join
      // the caller's identity to an address they do not own.
      if (source.action === "link-account") {
        const owner =
          user.id && (await ctx.context.internalAdapter.findUserById(user.id))
        if (!owner || owner.email !== user.email?.toLowerCase())
          return { error: "email_does_not_match" }
        return
      }
      if (source.action !== "create-user" || source.method === "email-password")
        return
      const allowed =
        user.email &&
        mayJoinWithSso(
          user.email,
          source.oauth?.providerId ?? "",
          source.oauth?.profile,
          env.SSO_ALLOWED_DOMAINS,
        )
      if (!allowed) return { error: "signup_not_allowed" }
    },
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
        returned: true,
      },
      canAccessTeam: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
        returned: true,
      },
    },
  },
  advanced: {
    // Preview sits behind Coolify's proxy, whose x-forwarded-proto makes the
    // derived scheme https. allowedHosts bounds a forged x-forwarded-host.
    trustedProxyHeaders: env.PREVIEW_MODE,
    // Browsers drop Secure cookies on plain HTTP, so an http:// extra origin
    // (a NAS on the LAN) turns the flag off. Unset: Better Auth's default.
    useSecureCookies: env.TRUSTED_ORIGINS.some((origin) =>
      origin.startsWith("http:"),
    )
      ? false
      : undefined,
  },
  plugins: [...ssoPlugins, tanstackStartCookies()],
})
