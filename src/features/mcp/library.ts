import type { LibraryItem } from "@excalidraw/excalidraw/types"
import { desc, inArray } from "drizzle-orm"
import type { Db } from "@/db"
import { libraryItems } from "@/db/schema"
import type { SceneElement } from "@/features/collab/protocol"
import { MAX_ROOM_SCENE_BYTES } from "@/features/collab/room-session"
import { instantiateLibraryItem, libraryItemSize } from "./scene/library"
import { MAX_ELEMENTS, SceneInputError } from "./scene/skeleton"

/** Enough to tell unnamed items apart and lay them out, without geometry. */
function describeItem(id: string, item: LibraryItem) {
  const live = item.elements.filter((element) => !element.isDeleted)
  // Saves check only an element's id and type, so text may be missing.
  const text = (
    live.find((el) => el.type === "text") as { text?: unknown } | undefined
  )?.text
  return {
    id,
    name: item.name?.slice(0, 200) || null,
    elementCount: live.length,
    types: [...new Set(live.map(({ type }) => type))].sort(),
    sampleText: typeof text === "string" ? text.slice(0, 120) : null,
    // null: malformed elements.
    size: libraryItemSize(item.elements),
  }
}

/** Newest first, as the Library panel shows them. */
export async function listLibraryItems(db: Db, limit: number, offset: number) {
  const rows = await db
    .select({ id: libraryItems.id, item: libraryItems.item })
    .from(libraryItems)
    .orderBy(desc(libraryItems.seq))
    .limit(limit)
    .offset(offset)
  return rows.map(({ id, item }) => describeItem(id, item))
}

type Placement = { id: string; x: number; y: number }

/** Copies of the placed items; `added` elements already count toward the cap. */
export async function planLibraryPlacements(
  db: Db,
  placements: Placement[],
  added: number,
) {
  const ids = [...new Set(placements.map(({ id }) => id))]
  const rows = ids.length
    ? await db.select().from(libraryItems).where(inArray(libraryItems.id, ids))
    : []
  const sources = new Map(rows.map(({ id, item }) => [id, item]))
  const elements: SceneElement[] = []
  const changes: string[] = []
  let bytes = 0
  for (const { id, x, y } of placements) {
    const item = sources.get(id)
    if (!item)
      throw new SceneInputError(
        `Unknown Team library id "${id}". Use list_library_items.`,
      )
    // Excalidraw's library keeps no image files, so a copy would be blank.
    if (item.elements.some((el) => el.type === "image" && !el.isDeleted))
      throw new SceneInputError(
        `Library item "${id}" has an image. Images in library items are not supported.`,
      )
    const copies = instantiateLibraryItem(item.elements, x, y)
    if (added + elements.length + copies.length > MAX_ELEMENTS)
      throw new SceneInputError(
        `Add at most ${MAX_ELEMENTS} elements, including library contents.`,
      )
    bytes += Buffer.byteLength(JSON.stringify(copies))
    if (bytes > MAX_ROOM_SCENE_BYTES)
      throw new SceneInputError(
        "The expanded library items exceed the scene size limit.",
      )
    elements.push(...copies)
    // Names can be long, and each placement repeats it.
    const name = item.name?.slice(0, 200) || id
    changes.push(`Add library item ${name} at (${x}, ${y})`)
  }
  return { elements, changes }
}
