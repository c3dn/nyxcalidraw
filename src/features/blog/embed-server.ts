"use server"

import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { env } from "@/env"
import { ssoProviders } from "@/features/auth/sso"
import { auth } from "@/lib/auth"

/**
 * Checks whether the browser has a valid Draw session without redirecting to
 * `/login` (an IdP redirect inside an iframe is typically blocked by
 * X-Frame-Options). Also ships the configured BLOG_EMBED_ORIGINS for strict
 * postMessage origin checks on the client.
 */
export const getEmbedContext = createServerFn({ method: "GET" }).handler(
  async () => {
    const headers = getRequestHeaders()
    const session = await auth.api.getSession({ headers })
    return {
      signedIn: Boolean(session),
      userId: session?.user.id ?? null,
      allowedParentOrigins: env.BLOG_EMBED_ORIGINS,
      oidcOnly: env.OIDC_ONLY,
      ssoProviders,
    }
  },
)
