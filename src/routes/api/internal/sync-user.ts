// Internal role and revocation sync endpoint called by Nyxta projekt-dienst
// whenever an admin updates a user's Draw permission in the Cloud Console.
// Guarded by a shared bearer secret (NYXTA_SYNC_SECRET) and cluster NetworkPolicy.

import { timingSafeEqual } from "node:crypto"
import { createFileRoute } from "@tanstack/react-router"
import { eq, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { accessTokens, oauthGrants, sessions, users } from "@/db/schema"
import { env } from "@/env"
import { rooms } from "@/features/collab/room-registry"
import {
  evictUser,
  evictUserFromTeamRooms,
} from "@/features/collab/room-session"

const syncPayload = z.object({
  email: z.string().trim().email(),
  drawRole: z.enum(["none", "private", "team", "admin"]),
})

function authorized(request: Request, expected: string): boolean {
  const header = request.headers.get("authorization") ?? ""
  const match = header.match(/^Bearer\s+(\S+)$/i)
  if (!match) return false
  const got = Buffer.from(match[1], "utf8")
  const want = Buffer.from(expected, "utf8")
  return got.length === want.length && timingSafeEqual(got, want)
}

export const Route = createFileRoute("/api/internal/sync-user")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!env.NYXTA_SYNC_SECRET) {
          return new Response("Not Found", { status: 404 })
        }
        if (!authorized(request, env.NYXTA_SYNC_SECRET)) {
          return Response.json({ error: "unauthorized" }, { status: 401 })
        }
        let raw: unknown
        try {
          raw = await request.json()
        } catch {
          return Response.json({ error: "invalid_json" }, { status: 400 })
        }
        const parsed = syncPayload.safeParse(raw)
        if (!parsed.success) {
          return Response.json({ error: "invalid_input" }, { status: 400 })
        }

        const email = parsed.data.email.toLowerCase()
        const [user] = await db
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`)
        if (!user) {
          return Response.json({ synced: false })
        }

        const { drawRole } = parsed.data
        if (drawRole === "none") {
          await db.transaction(async (tx) => {
            await tx
              .update(users)
              .set({
                role: "user",
                canAccessTeam: false,
                updatedAt: new Date(),
              })
              .where(eq(users.id, user.id))
            await tx.delete(sessions).where(eq(sessions.userId, user.id))
            await tx
              .delete(accessTokens)
              .where(eq(accessTokens.userId, user.id))
            await tx.delete(oauthGrants).where(eq(oauthGrants.userId, user.id))
          })
          await evictUser(rooms, user.id)
          return Response.json({ synced: true, revoked: true })
        }

        const role = drawRole === "admin" ? "admin" : "user"
        const canAccessTeam = drawRole === "team" || drawRole === "admin"
        await db
          .update(users)
          .set({ role, canAccessTeam, updatedAt: new Date() })
          .where(eq(users.id, user.id))
        if (!canAccessTeam) {
          await evictUserFromTeamRooms(rooms, user.id)
        }
        return Response.json({ synced: true, role, canAccessTeam })
      },
    },
  },
})
