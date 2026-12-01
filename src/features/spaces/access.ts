// The access rule: a member can see and act on a drawing or folder iff it is
// in their Private space or it lives in Team and they have Team access. Every
// server module that reads or writes drawings or folders goes through here;
// none checks createdBy itself.

import { eq, type SQL, sql } from "drizzle-orm"
import type { Db } from "@/db"
import { type drawings, type folders, type Space, users } from "@/db/schema"

type SpacedTable = typeof drawings | typeof folders

/** Where condition: rows of `table` that `userId` can see and act on. */
export function accessibleTo(table: SpacedTable, userId: string): SQL {
  return sql`((${eq(table.createdBy, userId)} and ${eq(table.space, "private")}) or (${eq(table.space, "team")} and exists (select 1 from ${users} where ${eq(users.id, userId)} and ${eq(users.canAccessTeam, true)})))`
}

/** Where condition: `userId`'s own Private rows, the ones only they can see. */
export function inPrivateSpaceOf(table: SpacedTable, userId: string): SQL {
  return sql`(${eq(table.createdBy, userId)} and ${eq(table.space, "private")})`
}

/** Whether `userId` is permitted to read or write Team space content. */
export async function hasTeamAccess(
  db: Pick<Db, "select">,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ canAccessTeam: users.canAccessTeam })
    .from(users)
    .where(eq(users.id, userId))
  return row?.canAccessTeam ?? false
}

/** The columns the access rule reads. */
export type AccessRow = { space: Space; createdBy: string | null }

/** The access rule for a row already in memory, such as a Room's drawing. */
export function canAccess(
  row: AccessRow,
  userId: string,
  canAccessTeam = true,
): boolean {
  if (row.space === "team") return canAccessTeam
  return row.createdBy === userId
}
