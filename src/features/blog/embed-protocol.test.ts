import { expect, test } from "vitest"
import {
  EMBED_MESSAGE_TYPES,
  isAllowedParentOrigin,
  parseFlushRequest,
  resolveParentTargetOrigin,
} from "./embed-protocol"

test("isAllowedParentOrigin accepts configured origins and self, rejects others", () => {
  const allowed = ["https://nyxta.dev", "http://localhost:5173"]
  expect(isAllowedParentOrigin("https://nyxta.dev", allowed)).toBe(true)
  expect(isAllowedParentOrigin("http://localhost:5173", allowed)).toBe(true)
  expect(
    isAllowedParentOrigin(
      "https://draw.nyxta.dev",
      allowed,
      "https://draw.nyxta.dev",
    ),
  ).toBe(true)
  expect(isAllowedParentOrigin("https://evil.example", allowed)).toBe(false)
  expect(isAllowedParentOrigin("", allowed)).toBe(false)
})

test("resolveParentTargetOrigin prefers verified referrer origin", () => {
  const allowed = ["https://nyxta.dev", "http://localhost:5173"]
  expect(resolveParentTargetOrigin("https://nyxta.dev/cms?id=3", allowed)).toBe(
    "https://nyxta.dev",
  )
  expect(
    resolveParentTargetOrigin("https://evil.example/page", allowed),
  ).toBeNull()
  expect(resolveParentTargetOrigin("", ["https://nyxta.dev"])).toBe(
    "https://nyxta.dev",
  )
})

test("parseFlushRequest validates message shape and drawing id", () => {
  expect(
    parseFlushRequest(
      {
        type: EMBED_MESSAGE_TYPES.flush,
        requestId: "req-1",
        drawingId: "d-1",
      },
      "d-1",
    ),
  ).toEqual({
    type: EMBED_MESSAGE_TYPES.flush,
    requestId: "req-1",
    drawingId: "d-1",
  })

  expect(
    parseFlushRequest(
      {
        type: EMBED_MESSAGE_TYPES.flush,
        requestId: "req-1",
        drawingId: "other",
      },
      "d-1",
    ),
  ).toBeNull()

  expect(parseFlushRequest({ type: "other" }, "d-1")).toBeNull()
})
