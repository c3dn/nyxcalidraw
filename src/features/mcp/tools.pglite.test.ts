// @vitest-environment node
import { randomUUID } from "node:crypto"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server"
import { eq } from "drizzle-orm"
import { expect, test, vi } from "vitest"
import type { Db } from "@/db"
import { demoAdmin } from "@/db/demo-content"
import { createPreviewDb } from "@/db/preview"
import { drawings, users } from "@/db/schema"
import { createAccessToken } from "@/features/access-tokens/tokens"
import { appendIndices, nextFractionalIndex } from "./scene/elements"
import { createMcpServer, type Member } from "./tools"

let testDb: Db
vi.mock("@/db", () => ({
  get db() {
    return testDb
  },
}))
vi.mock("@/env", () => ({ env: {} }))

async function callTool(
  db: Db,
  member: Member,
  name: string,
  args: Record<string, unknown>,
) {
  const origin = "https://draw.nyxta.dev"
  const server = createMcpServer(db, member, origin)
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  })
  await server.connect(transport)
  try {
    const response = await transport.handleRequest(
      new Request(`${origin}/mcp`, {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
    )
    const { result } = await response.json()
    return result
  } finally {
    await server.close()
  }
}

test("nextFractionalIndex and appendIndices always generate strictly greater Excalidraw keys", () => {
  expect(nextFractionalIndex(null)).toBe("a0")
  expect(nextFractionalIndex("Z9")).toBe("a0")
  expect(nextFractionalIndex("a0")).toBe("a1")
  expect(nextFractionalIndex("a0V")).toBe("a1")
  expect(nextFractionalIndex("az")).toBe("b00")
  expect(nextFractionalIndex("c000")).toBe("c001")
  for (const key of ["Z0", "a0", "a0V", "az", "azV", "bzz", "c009", "c"]) {
    expect(nextFractionalIndex(key) > key).toBe(true)
  }

  const indexed = appendIndices(
    [{ index: "c002" }, { index: "a1" }],
    [{ id: "old", index: "a1" }, { id: "new1", index: null }, { id: "new2" }],
  )
  expect(indexed[0].index).toBe("a1")
  expect(indexed[1].index).toBe("c003")
  expect(indexed[2].index).toBe("c004")
})

test("edit_drawing applies directly by default, supports Mermaid append, and keeps apply: false proposals", async () => {
  const db = await createPreviewDb()
  testDb = db
  const member: Member = { ...demoAdmin, client: "test-client" }

  const created = await callTool(db, member, "create_drawing", {
    name: "Architecture",
    elements: [
      { id: "api", type: "rectangle", label: "API" },
      { id: "db", type: "rectangle", label: "Postgres" },
      { type: "arrow", from: "api", to: "db" },
    ],
  })
  expect(created.isError).not.toBe(true)
  const { id } = JSON.parse(created.content[0].text)

  const edited = await callTool(db, member, "edit_drawing", {
    id,
    summary: "Add cache via Mermaid",
    mermaid: "flowchart LR\n  Cache[Redis] --> Metrics[Prometheus]",
    add: [{ type: "rectangle", label: "Gateway" }],
  })
  expect(edited.isError, edited.content[0].text).not.toBe(true)
  const editPayload = JSON.parse(edited.content[0].text)
  expect(editPayload.status).toBe("applied")
  expect(editPayload.elements).toBeGreaterThan(5)

  const [row] = await db.select().from(drawings).where(eq(drawings.id, id))
  const stored = JSON.parse(row.data ?? "{}") as {
    elements: Array<{ id: string; index?: string | null; isDeleted?: boolean }>
  }
  expect(row.searchText).toContain("Redis")
  expect(row.searchText).toContain("Gateway")
  // Every element persisted directly has a valid fractional index.
  for (const el of stored.elements) {
    expect(typeof el.index).toBe("string")
    expect(el.index?.length).toBeGreaterThan(0)
  }

  // Proposal mode (apply: false) leaves stored data untouched until Apply.
  const beforeData = row.data
  const proposal = await callTool(db, member, "edit_drawing", {
    id,
    apply: false,
    summary: "Proposed note",
    add: [{ type: "text", text: "Only proposed" }],
  })
  expect(proposal.isError).not.toBe(true)
  expect(JSON.parse(proposal.content[0].text)).toMatchObject({
    status: "pending",
  })
  const [afterRow] = await db.select().from(drawings).where(eq(drawings.id, id))
  expect(afterRow.data).toBe(beforeData)
}, 40_000)

test("rename_drawing, duplicate_drawing, and move_drawing_to_team respect permissions", async () => {
  const db = await createPreviewDb()
  testDb = db
  const adminMember: Member = { ...demoAdmin, client: "test-client" }

  const created = await callTool(db, adminMember, "create_drawing", {
    name: "Draft",
    space: "private",
    elements: [{ type: "rectangle", label: "Node" }],
  })
  const { id } = JSON.parse(created.content[0].text)

  const renamed = await callTool(db, adminMember, "rename_drawing", {
    id,
    name: "Renamed Draft",
  })
  expect(renamed.isError).not.toBe(true)
  expect(JSON.parse(renamed.content[0].text)).toMatchObject({
    id,
    name: "Renamed Draft",
  })

  const duplicated = await callTool(db, adminMember, "duplicate_drawing", {
    id,
    name: "Draft v2",
  })
  expect(duplicated.isError).not.toBe(true)
  const copy = JSON.parse(duplicated.content[0].text)
  expect(copy.id).not.toBe(id)
  expect(copy.name).toBe("Draft v2")

  const moved = await callTool(db, adminMember, "move_drawing_to_team", { id })
  expect(moved.isError).not.toBe(true)
  expect(JSON.parse(moved.content[0].text)).toMatchObject({
    id,
    space: "team",
    folder: null,
  })

  // A private-only member cannot move a drawing into Team.
  const privateUserId = randomUUID()
  await db.insert(users).values({
    id: privateUserId,
    name: "Private User",
    email: `${privateUserId}@example.com`,
    canAccessTeam: false,
  })
  const privateMember: Member = {
    id: privateUserId,
    name: "Private User",
    email: `${privateUserId}@example.com`,
    client: "test-client",
  }
  const privDrawing = await callTool(db, privateMember, "create_drawing", {
    name: "Solo",
    space: "private",
  })
  const privId = JSON.parse(privDrawing.content[0].text).id
  const denied = await callTool(db, privateMember, "move_drawing_to_team", {
    id: privId,
  })
  expect(denied.isError).toBe(true)
  expect(denied.content[0].text).toContain("Team access required")
}, 30_000)

test("mcpHandler serves both /mcp and /api/mcp with CORS and path-specific OAuth metadata", async () => {
  const db = await createPreviewDb()
  testDb = db
  const { mcpHandler } = await import("@/routes/api/mcp")
  const origin = "https://draw.nyxta.dev"

  const unauthShort = await mcpHandler(
    new Request(`${origin}/mcp`, { method: "POST" }),
    "/mcp",
  )
  expect(unauthShort.status).toBe(401)
  expect(unauthShort.headers.get("www-authenticate")).toContain(
    `${origin}/.well-known/oauth-protected-resource/mcp`,
  )
  expect(unauthShort.headers.get("access-control-allow-origin")).toBe("*")
  expect(unauthShort.headers.get("access-control-expose-headers")).toContain(
    "WWW-Authenticate",
  )

  const unauthApi = await mcpHandler(
    new Request(`${origin}/api/mcp`, { method: "POST" }),
    "/api/mcp",
  )
  expect(unauthApi.status).toBe(401)
  expect(unauthApi.headers.get("www-authenticate")).toContain(
    `${origin}/.well-known/oauth-protected-resource/api/mcp`,
  )

  const { token } = await createAccessToken(db, demoAdmin.id, "vitest")
  const authed = await mcpHandler(
    new Request(`${origin}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    }),
    "/mcp",
  )
  expect(authed.status).toBe(200)
  expect(authed.headers.get("access-control-allow-origin")).toBe("*")
  const raw = await authed.text()
  const jsonLine = raw
    .split(/\r?\n/)
    .find((line) => line.startsWith("data:"))
    ?.slice("data:".length)
    .trim()
  const body = JSON.parse(jsonLine ?? raw)
  const names = body.result.tools.map((t: { name: string }) => t.name)
  expect(names).toContain("edit_drawing")
  expect(names).toContain("rename_drawing")
  expect(names).toContain("duplicate_drawing")
  expect(names).toContain("move_drawing_to_team")
}, 30_000)
