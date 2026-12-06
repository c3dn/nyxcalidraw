import { afterEach, expect, test, vi } from "vitest"
import {
  embedFramePolicy,
  MAX_SERVER_FN_BODY_BYTES,
  noStoreByDefault,
  serverFnBodyLimit,
} from "./start"

afterEach(() => {
  vi.unstubAllEnvs()
})

const limit = (
  init: RequestInit & { length?: number },
  handlerType: "serverFn" | "router" = "serverFn",
) => {
  const headers = new Headers(init.headers)
  if (init.length !== undefined)
    headers.set("content-length", String(init.length))
  const next = vi.fn(async () => "handled")
  const result = serverFnBodyLimit.options.server?.({
    request: new Request("http://app.test/_serverFn/abc", {
      method: "POST",
      ...init,
      headers,
    }),
    handlerType,
    pathname: "/_serverFn/abc",
    context: undefined,
    next: next as never,
  })
  return { result, next }
}

test("a server fn body over the cap is refused before anything reads it", async () => {
  const { result, next } = limit({ length: MAX_SERVER_FN_BODY_BYTES + 1 })

  expect(next).not.toHaveBeenCalled()
  expect(await result).toMatchObject({ status: 413 })
})

test("a server fn body that declares no length is refused", async () => {
  const { result, next } = limit({})

  expect(next).not.toHaveBeenCalled()
  expect(await result).toMatchObject({ status: 411 })
})

test("a server fn body at the cap goes through", async () => {
  const { result, next } = limit({ length: MAX_SERVER_FN_BODY_BYTES })

  expect(next).toHaveBeenCalled()
  expect(await result).toBe("handled")
})

test("GET server fns and other routes are not touched", async () => {
  expect(limit({ method: "GET" }).next).toHaveBeenCalled()
  expect(limit({}, "router").next).toHaveBeenCalled()
})

const cacheControlAfter = async (response: Response) => {
  const result = await noStoreByDefault.options.server?.({
    request: new Request("http://app.test/draw/x.css"),
    handlerType: "router",
    pathname: "/draw/x.css",
    context: undefined,
    next: (async () => ({ response })) as never,
  })
  return (result as { response: Response }).response.headers.get(
    "cache-control",
  )
}

test("a response without Cache-Control is kept out of shared caches", async () => {
  expect(await cacheControlAfter(new Response("<html>"))).toBe(
    "private, no-store",
  )
})

test("a route's own Cache-Control is kept", async () => {
  const image = new Response("img", {
    headers: { "cache-control": "private, max-age=31536000, immutable" },
  })

  expect(await cacheControlAfter(image)).toBe(
    "private, max-age=31536000, immutable",
  )
})

test("embed routes fail closed when BLOG_EMBED_ORIGINS is unset", async () => {
  vi.stubEnv("BLOG_EMBED_ORIGINS", "")
  const result = await embedFramePolicy.options.server?.({
    request: new Request("http://app.test/embed/draw/123"),
    handlerType: "router",
    pathname: "/embed/draw/123",
    context: undefined,
    next: (async () => ({ response: new Response("<html>") })) as never,
  })
  const headers = (result as { response: Response }).response.headers
  expect(headers.get("content-security-policy")).toBe("frame-ancestors 'self'")
  expect(headers.get("x-frame-options")).toBe("SAMEORIGIN")
})

test("embed routes allow configured BLOG_EMBED_ORIGINS via frame-ancestors", async () => {
  vi.stubEnv(
    "BLOG_EMBED_ORIGINS",
    "https://nyxta.dev/cms, http://localhost:5173",
  )
  const result = await embedFramePolicy.options.server?.({
    request: new Request("http://app.test/embed/draw/123"),
    handlerType: "router",
    pathname: "/embed/draw/123",
    context: undefined,
    next: (async () => ({ response: new Response("<html>") })) as never,
  })
  const headers = (result as { response: Response }).response.headers
  expect(headers.get("content-security-policy")).toBe(
    "frame-ancestors 'self' https://nyxta.dev http://localhost:5173",
  )
  expect(headers.get("x-frame-options")).toBeNull()
})
