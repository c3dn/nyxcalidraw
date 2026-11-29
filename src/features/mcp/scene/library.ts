// Copies a Team library item: fresh ids, links inside the item remapped,
// links to anything outside it dropped.

import { randomInt } from "node:crypto"
import { z } from "zod"
import {
  MAX_ELEMENT_DEPTH,
  nestedDeeperThan,
  type SceneElement,
} from "@/features/collab/protocol"
import { readElement } from "../export/elements"
import { elementBounds, generateShape } from "../export/shape"
import { describeIssues, sceneElement } from "./element-input"
import { newId } from "./elements"
import { SceneInputError } from "./skeleton"

const item = z.object({ elements: z.array(sceneElement).min(1) })

/** The fields a copy rewrites; the rest is kept as is. */
type Source = {
  id?: unknown
  x: number
  y: number
  isDeleted?: boolean
  groupIds?: string[]
  frameId?: string | null
  containerId?: string | null
  boundElements?: { id: string }[] | null
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
}

const invalid = (reason: string) =>
  new SceneInputError(`Invalid library item: ${reason}`)

/** An element's [left, top, right, bottom] as Excalidraw draws it: curves and rotation included. */
const box = (source: Source) => {
  const element = readElement(source)
  return elementBounds(element, generateShape(element, "#ffffff"))
}

/** The live elements' bounds, or null when none has a box. */
function bounds(elements: Source[]) {
  // An element with no points, such as an empty freedraw, has no box.
  const boxes = elements
    .filter((el) => !el.isDeleted)
    .map(box)
    .filter((b) => b.every(Number.isFinite))
  if (boxes.length === 0) return null
  const left = Math.min(...boxes.map((b) => b[0]))
  const top = Math.min(...boxes.map((b) => b[1]))
  const width = Math.max(...boxes.map((b) => b[2])) - left
  const height = Math.max(...boxes.map((b) => b[3])) - top
  return { left, top, width, height }
}

/** An item's size, rounded, or null if it can't be copied. */
export function libraryItemSize(elements: unknown) {
  try {
    // Measures a real copy, so a size means placement works.
    const copies = instantiateLibraryItem(elements, 0, 0)
    const found = bounds(copies as unknown as Source[])
    return (
      found && {
        width: Math.round(found.width),
        height: Math.round(found.height),
      }
    )
  } catch (error) {
    if (error instanceof SceneInputError) return null
    throw error
  }
}

/** Copies one item with its top-left at (x, y). */
export function instantiateLibraryItem(
  elements: unknown,
  x: number,
  y: number,
): SceneElement[] {
  const parsed = item.safeParse({ elements })
  if (!parsed.success) throw invalid(describeIssues(parsed.error.issues))
  const all = parsed.data.elements as unknown as Source[]
  const ids = new Map<string, string>()
  all.forEach((element, index) => {
    const { id } = element
    if (typeof id !== "string" || !id || ids.has(id))
      throw invalid(`elements[${index}] needs a unique id.`)
    if (nestedDeeperThan(element, MAX_ELEMENT_DEPTH))
      throw invalid(`elements[${index}] is nested too deep.`)
    ids.set(id, newId())
  })
  // Deleted elements aren't copied, so links to them are dropped too.
  for (const { id, isDeleted } of all) if (isDeleted) ids.delete(id as string)
  const sources = all.filter((element) => !element.isDeleted)
  const found = bounds(sources)
  if (!found) throw invalid("nothing in it can be drawn.")
  const { left, top } = found
  const groups = new Map<string, string>()
  const group = (id: string) =>
    groups.get(id) ?? (groups.set(id, newId()).get(id) as string)
  // Absent stays absent; a link outside the item becomes null.
  const ref = (id: string | null | undefined) =>
    id ? (ids.get(id) ?? null) : id
  const bind = <T extends { elementId: string }>(binding?: T | null) =>
    binding &&
    (ids.has(binding.elementId)
      ? { ...binding, elementId: ids.get(binding.elementId) as string }
      : null)

  return sources.map((source) => ({
    ...source,
    id: ids.get(source.id as string) as string,
    x: source.x - left + x,
    y: source.y - top + y,
    groupIds: source.groupIds?.map(group),
    frameId: ref(source.frameId),
    containerId: ref(source.containerId),
    boundElements: source.boundElements?.flatMap((bound) => {
      const id = ids.get(bound.id)
      return id ? [{ ...bound, id }] : []
    }),
    startBinding: bind(source.startBinding),
    endBinding: bind(source.endBinding),
    index: null,
    version: 1,
    versionNonce: randomInt(1, 2 ** 31),
  }))
}
