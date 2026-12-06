// Internal blog CMS integration endpoints, called server-to-server by
// nyxta-blog under a shared bearer secret (NYXTA_BLOG_SECRET) and cluster
// NetworkPolicy. Every call resolves the acting blog editor by email and
// enforces Nyxcalidraw's own Space permissions (Private / Team).

import { timingSafeEqual } from "node:crypto"
import { and, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import type { Db } from "@/db"
import { drawings, type Space, spaces, users } from "@/db/schema"
import { rooms } from "@/features/collab/room-registry"
import { roomElements } from "@/features/collab/room-session"
import { insertDrawing } from "@/features/drawings/create"
import { listDrawings } from "@/features/drawings/list"
import { matchDrawing, parseSceneElements } from "@/features/drawings/search"
import { listFolders } from "@/features/folders/list"
import { folderPaths } from "@/features/folders/subtree"
import { listUpdates } from "@/features/list-updates/hub"
import {
  type ExportCrop,
  type ExportFrameSummary,
  exportImage,
} from "@/features/mcp/export/image"
import {
  loadImageFiles,
  sceneBackgroundColor,
} from "@/features/mcp/export/scene-data"
import { hasDrawnElements } from "@/features/mcp/export/svg"
import { accessibleTo, hasTeamAccess } from "@/features/spaces/access"

export const USER_EMAIL_HEADER = "x-nyxta-user-email"

const emailSchema = z.string().trim().email()

const createDrawingPayload = z.object({
  name: z.string().trim().min(1).max(200),
  space: z.enum(spaces).default("private"),
  folderId: z.string().min(1).nullable().optional(),
})

function isAuthorized(request: Request, expected: string): boolean {
  const header = request.headers.get("authorization") ?? ""
  const match = header.match(/^Bearer\s+(\S+)$/i)
  if (!match) return false
  const got = Buffer.from(match[1], "utf8")
  const want = Buffer.from(expected, "utf8")
  return got.length === want.length && timingSafeEqual(got, want)
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })
}

type ResolvedMember =
  | { ok: true; user: { id: string; email: string; canAccessTeam: boolean } }
  | { ok: false; response: Response }

async function resolveBlogMember(
  db: Db,
  request: Request,
  secret: string | undefined,
): Promise<ResolvedMember> {
  if (!secret) {
    return { ok: false, response: new Response("Not Found", { status: 404 }) }
  }
  if (!isAuthorized(request, secret)) {
    return {
      ok: false,
      response: jsonResponse({ error: "unauthorized" }, 401),
    }
  }
  const rawEmail = request.headers.get(USER_EMAIL_HEADER) ?? ""
  const parsedEmail = emailSchema.safeParse(rawEmail)
  if (!parsedEmail.success) {
    return {
      ok: false,
      response: jsonResponse({ error: "invalid_user_email" }, 400),
    }
  }
  const email = parsedEmail.data.toLowerCase()
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      canAccessTeam: users.canAccessTeam,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)

  if (!user) {
    return {
      ok: false,
      response: jsonResponse({ error: "no_draw_account" }, 403),
    }
  }
  return { ok: true, user }
}

export async function handleBlogListDrawings(
  db: Db,
  request: Request,
  secret: string | undefined,
): Promise<Response> {
  const resolved = await resolveBlogMember(db, request, secret)
  if (!resolved.ok) return resolved.response

  const { user } = resolved
  const url = new URL(request.url)
  const rawSpace = url.searchParams.get("space")?.trim()
  const spaceFilter: Space | undefined =
    rawSpace === "private" || rawSpace === "team" ? rawSpace : undefined
  const query = url.searchParams.get("q")?.trim() ?? ""

  const [allDrawings, allFolders, canAccessTeam] = await Promise.all([
    listDrawings(db, user.id),
    listFolders(db, user.id),
    hasTeamAccess(db, user.id),
  ])

  const paths = folderPaths(allFolders)
  const filtered = allDrawings
    .filter((drawing) => !spaceFilter || drawing.space === spaceFilter)
    .filter((drawing) => {
      if (!query) return true
      if (matchDrawing(drawing, query) !== null) return true
      const folderPath = drawing.folderId
        ? (paths.get(drawing.folderId) ?? "")
        : ""
      return folderPath.toLowerCase().includes(query.toLowerCase())
    })

  return jsonResponse({
    user: {
      id: user.id,
      canAccessTeam,
    },
    drawings: filtered.map((drawing) => ({
      id: drawing.id,
      name: drawing.name,
      space: drawing.space,
      folderId: drawing.folderId,
      folderPath: drawing.folderId
        ? (paths.get(drawing.folderId) ?? null)
        : null,
      updatedAt: drawing.updatedAt.toISOString(),
      createdAt: drawing.createdAt.toISOString(),
    })),
    folders: allFolders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      space: folder.space,
      parentId: folder.parentId,
      path: paths.get(folder.id) ?? folder.name,
    })),
  })
}

export async function handleBlogCreateDrawing(
  db: Db,
  request: Request,
  secret: string | undefined,
): Promise<Response> {
  const resolved = await resolveBlogMember(db, request, secret)
  if (!resolved.ok) return resolved.response

  const { user } = resolved
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400)
  }

  const parsed = createDrawingPayload.safeParse(raw)
  if (!parsed.success) {
    return jsonResponse({ error: "invalid_input" }, 400)
  }

  const { name, space, folderId } = parsed.data
  try {
    const created = await insertDrawing(db, user.id, {
      name,
      space,
      folderId: folderId ?? null,
      elements: [],
    })
    listUpdates.notify()

    const [row] = await db
      .select({
        id: drawings.id,
        name: drawings.name,
        space: drawings.space,
        folderId: drawings.folderId,
        createdAt: drawings.createdAt,
        updatedAt: drawings.updatedAt,
      })
      .from(drawings)
      .where(eq(drawings.id, created.id))

    const allFolders = row?.folderId ? await listFolders(db, user.id) : []
    const paths = folderPaths(allFolders)

    return jsonResponse(
      {
        drawing: {
          id: created.id,
          name: row?.name ?? name,
          space: created.space,
          folderId: row?.folderId ?? folderId ?? null,
          folderPath: row?.folderId ? (paths.get(row.folderId) ?? null) : null,
          updatedAt: (row?.updatedAt ?? new Date()).toISOString(),
          createdAt: (row?.createdAt ?? new Date()).toISOString(),
        },
      },
      201,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message === "Team access required") {
      return jsonResponse({ error: "team_access_required" }, 403)
    }
    if (message.toLowerCase().includes("folder")) {
      return jsonResponse({ error: "invalid_folder" }, 400)
    }
    throw error
  }
}

const MAX_CROP_EXTENT = 100_000
const MAX_CROP_COORD = 1_000_000
const MAX_FRAMES_HEADER_CHARS = 6_000

function parseCropQuery(
  url: URL,
): { ok: true; crop: ExportCrop | undefined } | { ok: false } {
  const rawX = url.searchParams.get("cropX")
  const rawY = url.searchParams.get("cropY")
  const rawW = url.searchParams.get("cropW")
  const rawH = url.searchParams.get("cropH")
  if (rawX === null && rawY === null && rawW === null && rawH === null) {
    return { ok: true, crop: undefined }
  }
  if (rawX === null || rawY === null || rawW === null || rawH === null) {
    return { ok: false }
  }
  const x = Number(rawX)
  const y = Number(rawY)
  const width = Number(rawW)
  const height = Number(rawH)
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    Math.abs(x) > MAX_CROP_COORD ||
    Math.abs(y) > MAX_CROP_COORD ||
    width < 1 ||
    height < 1 ||
    width > MAX_CROP_EXTENT ||
    height > MAX_CROP_EXTENT
  ) {
    return { ok: false }
  }
  return { ok: true, crop: { x, y, width, height } }
}

function encodeFramesHeader(frames: ExportFrameSummary[]): string | null {
  if (frames.length === 0) return null
  const compact = frames.slice(0, 50).map((f) => ({
    id: f.id,
    name: f.name.slice(0, 60),
    x: f.x,
    y: f.y,
    width: f.width,
    height: f.height,
  }))
  const encoded = encodeURIComponent(JSON.stringify(compact))
  return encoded.length <= MAX_FRAMES_HEADER_CHARS ? encoded : null
}

export async function handleBlogExportDrawing(
  db: Db,
  request: Request,
  drawingId: string,
  secret: string | undefined,
): Promise<Response> {
  const resolved = await resolveBlogMember(db, request, secret)
  if (!resolved.ok) return resolved.response

  const { user } = resolved
  const url = new URL(request.url)
  const isPreview = url.searchParams.get("preview") === "1"
  const parsedCrop = parseCropQuery(url)
  if (!parsedCrop.ok) {
    return jsonResponse({ error: "invalid_crop" }, 400)
  }
  const { crop } = parsedCrop

  const [drawing] = await db
    .select({
      id: drawings.id,
      name: drawings.name,
      data: drawings.data,
      space: drawings.space,
      updatedAt: drawings.updatedAt,
    })
    .from(drawings)
    .where(
      and(
        eq(drawings.id, drawingId),
        accessibleTo(drawings, user.id),
        isNull(drawings.deletedAt),
      ),
    )

  if (!drawing) {
    return jsonResponse({ error: "drawing_not_found" }, 404)
  }

  // A live Room holds newer edits than the stored scene.
  const elements =
    (await roomElements(rooms, drawing.id)) ?? parseSceneElements(drawing.data)
  if (!elements) {
    return jsonResponse({ error: "drawing_corrupt" }, 422)
  }

  const files = await loadImageFiles(db, drawing.id, elements)
  const image = await exportImage(elements, files, {
    format: "svg",
    darkMode: false,
    background: false,
    backgroundColor: sceneBackgroundColor(drawing.data),
    padding: 16,
    scale: 1,
    crop,
  })

  if (!image) {
    if (isPreview) {
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "private, no-store" },
      })
    }
    const code =
      crop && hasDrawnElements(elements) ? "crop_empty" : "drawing_empty"
    return jsonResponse({ error: code }, 422)
  }

  const headers: Record<string, string> = {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Drawing-Id": drawing.id,
    "X-Drawing-Name": encodeURIComponent(drawing.name),
    "X-Drawing-Space": drawing.space,
    "X-Drawing-Width": String(image.width),
    "X-Drawing-Height": String(image.height),
    "X-Drawing-Origin-X": String(image.sceneOriginX),
    "X-Drawing-Origin-Y": String(image.sceneOriginY),
    "X-Drawing-Scene-Width": String(image.sceneWidth),
    "X-Drawing-Scene-Height": String(image.sceneHeight),
  }
  if (crop) {
    headers["X-Drawing-Cropped"] = "1"
  }
  const encodedFrames = encodeFramesHeader(image.frames)
  if (encodedFrames) {
    headers["X-Drawing-Frames"] = encodedFrames
  }

  return new Response(new Uint8Array(image.data), {
    status: 200,
    headers,
  })
}
