// Strict origin-checked postMessage protocol between the embedded Draw canvas
// (`/embed/draw/$id`) and the parent blog CMS modal.

export const EMBED_MESSAGE_TYPES = {
  ready: "nyxcalidraw:embed:ready",
  flush: "nyxcalidraw:embed:flush",
  flushed: "nyxcalidraw:embed:flushed",
  unavailable: "nyxcalidraw:embed:unavailable",
  authComplete: "nyxcalidraw:auth-complete",
} as const

export type FlushRequestMessage = {
  type: typeof EMBED_MESSAGE_TYPES.flush
  requestId: string
  drawingId: string
}

export type EmbedToParentMessage =
  | {
      type: typeof EMBED_MESSAGE_TYPES.ready
      drawingId: string
    }
  | {
      type: typeof EMBED_MESSAGE_TYPES.flushed
      requestId: string
      drawingId: string
      ok: true
      empty: boolean
      name: string
    }
  | {
      type: typeof EMBED_MESSAGE_TYPES.flushed
      requestId: string
      drawingId: string
      ok: false
      error: string
    }
  | {
      type: typeof EMBED_MESSAGE_TYPES.unavailable
      drawingId: string
      reason: "not_found" | "trashed"
    }

/** Checks whether a postMessage event origin is permitted to talk to the embed. */
export function isAllowedParentOrigin(
  origin: string,
  allowedOrigins: readonly string[],
  selfOrigin?: string,
): boolean {
  if (!origin) return false
  if (selfOrigin && origin === selfOrigin) return true
  return allowedOrigins.includes(origin)
}

/**
 * Extracts a trusted parent origin from `document.referrer` (or an explicit
 * allowlist when there is only one entry), never returning `*`.
 */
export function resolveParentTargetOrigin(
  referrer: string,
  allowedOrigins: readonly string[],
  selfOrigin?: string,
): string | null {
  if (referrer) {
    try {
      const origin = new URL(referrer).origin
      if (isAllowedParentOrigin(origin, allowedOrigins, selfOrigin)) {
        return origin
      }
    } catch {
      // Ignore malformed referrer.
    }
  }
  if (allowedOrigins.length === 1) {
    return allowedOrigins[0] ?? null
  }
  return selfOrigin ?? null
}

/** Parses an incoming flush request from the parent window. */
export function parseFlushRequest(
  data: unknown,
  expectedDrawingId: string,
): FlushRequestMessage | null {
  if (typeof data !== "object" || data === null) return null
  const record = data as Record<string, unknown>
  if (record.type !== EMBED_MESSAGE_TYPES.flush) return null
  if (typeof record.requestId !== "string" || !record.requestId) return null
  if (record.drawingId !== expectedDrawingId) return null
  return {
    type: EMBED_MESSAGE_TYPES.flush,
    requestId: record.requestId,
    drawingId: expectedDrawingId,
  }
}
