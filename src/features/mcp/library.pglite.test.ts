// @vitest-environment node
import type { LibraryItem } from "@excalidraw/excalidraw/types"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server"
import { eq } from "drizzle-orm"
import { expect, test, vi } from "vitest"
import { demoAdmin } from "@/db/demo-content"
import { createPreviewDb } from "@/db/preview"
import { drawings, libraryItems } from "@/db/schema"
import { listLibraryItems, planLibraryPlacements } from "./library"
import { createMcpServer } from "./tools"

// No live rooms in this test; don't initialize the app's database singleton.
vi.mock("@/db", () => ({ db: undefined }))

const row = (id: string, elements: Record<string, unknown>[]) => ({
  id,
  item: {
    id,
    status: "published",
    created: 1,
    elements,
  } as unknown as LibraryItem,
})

// A labeled button: a box with its text inside.
const button = row("button", [
  {
    id: "box",
    type: "rectangle",
    x: 10,
    y: 20,
    width: 120,
    height: 40,
    boundElements: [{ id: "label", type: "text" }],
  },
  {
    id: "label",
    type: "text",
    x: 30,
    y: 30,
    width: 80,
    height: 20,
    text: "Sign in",
    containerId: "box",
  },
])
const photo = row("photo", [
  { id: "i", type: "image", fileId: "f", x: 0, y: 0, width: 20, height: 20 },
])

test("lists items with their size and places independent copies", async () => {
  const db = await createPreviewDb()
  await db.insert(libraryItems).values([photo, button])

  expect(await listLibraryItems(db, 10, 0)).toEqual([
    {
      id: "button",
      name: null,
      elementCount: 2,
      types: ["rectangle", "text"],
      sampleText: "Sign in",
      size: { width: 120, height: 40 },
    },
    expect.objectContaining({ id: "photo", types: ["image"] }),
  ])

  const { elements, changes } = await planLibraryPlacements(
    db,
    [
      { id: "button", x: 0, y: 0 },
      { id: "button", x: 200, y: 0 },
    ],
    0,
  )
  expect(changes).toHaveLength(2)
  expect(new Set(elements.map(({ id }) => id)).size).toBe(4)
  const [, firstLabel, secondBox, secondLabel] = elements
  expect(secondBox).toMatchObject({ x: 200, y: 0 })
  expect(secondLabel.containerId).toBe(secondBox.id)
  expect(firstLabel.containerId).not.toBe(secondBox.id)

  await expect(
    planLibraryPlacements(db, [{ id: "photo", x: 0, y: 0 }], 0),
  ).rejects.toThrow(/has an image/)
  await expect(
    planLibraryPlacements(db, [{ id: "gone", x: 0, y: 0 }], 0),
  ).rejects.toThrow(/gone/)
  await expect(
    planLibraryPlacements(db, [{ id: "button", x: 0, y: 0 }], 499),
  ).rejects.toThrow(/at most/)
}, 30_000)

test("create_drawing stores library copies at the given position", async () => {
  const db = await createPreviewDb()
  await db.insert(libraryItems).values(button)
  const origin = "http://localhost"
  const server = createMcpServer(db, { ...demoAdmin, client: "test" }, origin)
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  })
  await server.connect(transport)
  try {
    const response = await transport.handleRequest(
      new Request(`${origin}/api/mcp`, {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_drawing",
            arguments: {
              name: "Login",
              libraryItems: [{ id: "button", x: 90, y: -20 }],
            },
          },
        }),
      }),
    )
    const { result } = await response.json()
    expect(result.isError, result.content[0].text).not.toBe(true)
    const { id } = JSON.parse(result.content[0].text)
    const [drawing] = await db
      .select()
      .from(drawings)
      .where(eq(drawings.id, id))
    const { elements } = JSON.parse(drawing.data ?? "null")
    expect(elements).toMatchObject([
      { type: "rectangle", x: 90, y: -20 },
      { type: "text", x: 110, y: -10, text: "Sign in" },
    ])
    expect(drawing.searchText).toContain("Sign in")
  } finally {
    await server.close()
  }
}, 30_000)
