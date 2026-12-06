// @vitest-environment node
import { beforeAll, expect, test, vi } from "vitest"
import type { Db } from "@/db/index"
import { createPreviewDb } from "@/db/preview"
import { drawings, folders, users } from "@/db/schema"
import {
  handleBlogCreateDrawing,
  handleBlogExportDrawing,
  handleBlogListDrawings,
  USER_EMAIL_HEADER,
} from "./internal-api"

let db: Db
vi.mock("@/db", () => ({
  get db() {
    return db
  },
}))
vi.mock("@/env", () => ({ env: {} }))

const SECRET = "blog-secret-012345678901234567890123456789"

const alice = {
  id: "blog-alice",
  email: "alice@nyxta.dev",
  name: "Alice",
  canAccessTeam: true,
}
const bob = {
  id: "blog-bob",
  email: "bob@nyxta.dev",
  name: "Bob",
  canAccessTeam: false,
}

const sampleElement = {
  id: "rect-1",
  type: "rectangle",
  x: 10,
  y: 20,
  width: 120,
  height: 60,
  angle: 0,
  strokeColor: "#101216",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: null,
  seed: 1,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  boundElements: null,
  updated: 1,
  link: null,
  locked: false,
}

beforeAll(async () => {
  db = await createPreviewDb()
  await db.insert(users).values([alice, bob])
  await db.insert(folders).values([
    {
      id: "blog-folder-private",
      name: "Artikel",
      space: "private",
      createdBy: alice.id,
    },
    {
      id: "blog-folder-team",
      name: "Architektur",
      space: "team",
      createdBy: alice.id,
    },
  ])
  await db.insert(drawings).values([
    {
      id: "blog-d-alice-private",
      name: "Alice Private WAF",
      space: "private",
      createdBy: alice.id,
      folderId: "blog-folder-private",
      data: JSON.stringify({ elements: [sampleElement], appState: {} }),
      searchText: "CrowdSec WireGuard",
    },
    {
      id: "blog-d-team",
      name: "Team Cluster Diagram",
      space: "team",
      createdBy: alice.id,
      folderId: "blog-folder-team",
      data: JSON.stringify({ elements: [sampleElement], appState: {} }),
      searchText: "Kubernetes Cozystack",
    },
    {
      id: "blog-d-empty",
      name: "Empty Canvas",
      space: "private",
      createdBy: alice.id,
      data: JSON.stringify({ elements: [], appState: {} }),
      searchText: "",
    },
    {
      id: "blog-d-trashed",
      name: "Trashed Diagram",
      space: "private",
      createdBy: alice.id,
      deletedAt: new Date(),
      data: JSON.stringify({ elements: [sampleElement], appState: {} }),
      searchText: "",
    },
  ])
}, 30_000)

function authedRequest(
  path: string,
  email: string,
  init: RequestInit = {},
): Request {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${SECRET}`)
  headers.set(USER_EMAIL_HEADER, email)
  return new Request(`http://draw.local${path}`, { ...init, headers })
}

test("returns 404 when NYXTA_BLOG_SECRET is unset", async () => {
  const req = authedRequest("/api/internal/blog/drawings", alice.email)
  const res = await handleBlogListDrawings(db, req, undefined)
  expect(res.status).toBe(404)
})

test("rejects bad bearer secret with 401", async () => {
  const req = new Request("http://draw.local/api/internal/blog/drawings", {
    headers: {
      Authorization: "Bearer wrong-secret",
      [USER_EMAIL_HEADER]: alice.email,
    },
  })
  const res = await handleBlogListDrawings(db, req, SECRET)
  expect(res.status).toBe(401)
})

test("returns 403 no_draw_account for unknown user email", async () => {
  const req = authedRequest("/api/internal/blog/drawings", "ghost@nyxta.dev")
  const res = await handleBlogListDrawings(db, req, SECRET)
  expect(res.status).toBe(403)
  expect(await res.json()).toEqual({ error: "no_draw_account" })
})

test("lists visible Private and Team drawings with folder paths and search", async () => {
  const res = await handleBlogListDrawings(
    db,
    authedRequest("/api/internal/blog/drawings?q=WireGuard", alice.email),
    SECRET,
  )
  expect(res.status).toBe(200)
  const body = (await res.json()) as {
    user: { canAccessTeam: boolean }
    drawings: Array<{ id: string; folderPath: string | null }>
  }
  expect(body.user.canAccessTeam).toBe(true)
  expect(body.drawings.map((d) => d.id)).toEqual(["blog-d-alice-private"])
  expect(body.drawings[0]?.folderPath).toBe("Artikel")
})

test("enforces Space isolation for member without Team access", async () => {
  const res = await handleBlogListDrawings(
    db,
    authedRequest("/api/internal/blog/drawings", bob.email),
    SECRET,
  )
  expect(res.status).toBe(200)
  const body = (await res.json()) as {
    user: { canAccessTeam: boolean }
    drawings: Array<{ id: string }>
  }
  expect(body.user.canAccessTeam).toBe(false)
  expect(body.drawings.map((d) => d.id)).not.toContain("blog-d-alice-private")
  expect(body.drawings.map((d) => d.id)).not.toContain("blog-d-team")
})

test("creates a new drawing defaulting to Private space and blocks unauthorized Team create", async () => {
  const okRes = await handleBlogCreateDrawing(
    db,
    authedRequest("/api/internal/blog/drawings", bob.email, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bob Sketch" }),
    }),
    SECRET,
  )
  expect(okRes.status).toBe(201)
  const created = (await okRes.json()) as {
    drawing: { id: string; name: string; space: string }
  }
  expect(created.drawing.name).toBe("Bob Sketch")
  expect(created.drawing.space).toBe("private")

  const teamRes = await handleBlogCreateDrawing(
    db,
    authedRequest("/api/internal/blog/drawings", bob.email, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Forbidden Team", space: "team" }),
    }),
    SECRET,
  )
  expect(teamRes.status).toBe(403)
  expect(await teamRes.json()).toEqual({ error: "team_access_required" })
})

test("exports SVG with metadata headers, rejects empty canvas with 422, returns 204 for empty preview, and 404 for trashed/foreign", async () => {
  const svgRes = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export",
      alice.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(svgRes.status).toBe(200)
  expect(svgRes.headers.get("content-type")).toContain("image/svg+xml")
  expect(svgRes.headers.get("x-drawing-id")).toBe("blog-d-alice-private")
  expect(decodeURIComponent(svgRes.headers.get("x-drawing-name") ?? "")).toBe(
    "Alice Private WAF",
  )
  expect(svgRes.headers.get("x-drawing-space")).toBe("private")
  const svgText = await svgRes.text()
  expect(svgText).toContain("<svg")

  const emptyRes = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-empty/export",
      alice.email,
    ),
    "blog-d-empty",
    SECRET,
  )
  expect(emptyRes.status).toBe(422)
  expect(await emptyRes.json()).toEqual({ error: "drawing_empty" })

  const emptyPreviewRes = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-empty/export?preview=1",
      alice.email,
    ),
    "blog-d-empty",
    SECRET,
  )
  expect(emptyPreviewRes.status).toBe(204)

  const trashedRes = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-trashed/export",
      alice.email,
    ),
    "blog-d-trashed",
    SECRET,
  )
  expect(trashedRes.status).toBe(404)

  const foreignRes = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export",
      bob.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(foreignRes.status).toBe(404)
})

test("exports cropped SVG with scene origin headers, rejects invalid crop with 400 and empty crop with 422", async () => {
  // sampleElement is at x=10, y=20, width=120, height=60
  const uncropped = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export?preview=1",
      alice.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(uncropped.status).toBe(200)
  expect(uncropped.headers.get("x-drawing-origin-x")).toBe("-6")
  expect(uncropped.headers.get("x-drawing-origin-y")).toBe("4")
  expect(uncropped.headers.get("x-drawing-scene-width")).toBe("152")
  expect(uncropped.headers.get("x-drawing-scene-height")).toBe("92")
  expect(uncropped.headers.get("x-drawing-cropped")).toBeNull()

  const cropped = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export?cropX=0&cropY=10&cropW=80&cropH=50",
      alice.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(cropped.status).toBe(200)
  expect(cropped.headers.get("x-drawing-cropped")).toBe("1")
  expect(cropped.headers.get("x-drawing-origin-x")).toBe("0")
  expect(cropped.headers.get("x-drawing-origin-y")).toBe("10")
  expect(cropped.headers.get("x-drawing-width")).toBe("80")
  expect(cropped.headers.get("x-drawing-height")).toBe("50")
  expect(await cropped.text()).toContain('viewBox="0 0 80 50"')

  const invalidCrop = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export?cropX=0&cropY=0&cropW=-10&cropH=50",
      alice.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(invalidCrop.status).toBe(400)
  expect(await invalidCrop.json()).toEqual({ error: "invalid_crop" })

  const emptyCrop = await handleBlogExportDrawing(
    db,
    authedRequest(
      "/api/internal/blog/drawings/blog-d-alice-private/export?cropX=1000&cropY=1000&cropW=100&cropH=100",
      alice.email,
    ),
    "blog-d-alice-private",
    SECRET,
  )
  expect(emptyCrop.status).toBe(422)
  expect(await emptyCrop.json()).toEqual({ error: "crop_empty" })
})
