import { useQuery } from "@tanstack/react-query"
import { createFileRoute, useRouter } from "@tanstack/react-router"
import { createClientOnlyFn } from "@tanstack/react-start"
import { lazy, Suspense, useCallback, useEffect, useRef } from "react"
import { Mark } from "@/components/identity"
import { SignInForm } from "@/components/sign-in-form"
import { Button } from "@/components/ui/button"
import {
  EMBED_MESSAGE_TYPES,
  type EmbedToParentMessage,
  isAllowedParentOrigin,
  parseFlushRequest,
  resolveParentTargetOrigin,
} from "@/features/blog/embed-protocol"
import { getEmbedContext } from "@/features/blog/embed-server"
import { drawingQueryOptions } from "@/features/drawings/queries"
import { useApplyTheme, useStoredTheme } from "@/hooks/use-theme"
import { useDocumentTitle } from "@/lib/document-title"
import { m } from "@/paraglide/messages"
import type { EmbedFlushResult } from "@/routes/_app/-components/DrawingCanvas"

const DrawingCanvas = lazy(
  createClientOnlyFn(() => import("@/routes/_app/-components/DrawingCanvas")),
)

type EmbedSearch = {
  theme?: "light" | "dark"
}

const LoadingState = () => (
  <div
    role="status"
    aria-label={m.drawing_loading()}
    className="flex h-dvh items-center justify-center bg-card"
  >
    <Mark className="h-8 w-8 animate-pulse text-iris motion-reduce:animate-none" />
  </div>
)

export const Route = createFileRoute("/embed/draw/$id")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): EmbedSearch => ({
    theme:
      search.theme === "light" || search.theme === "dark"
        ? search.theme
        : undefined,
  }),
  loader: async () => getEmbedContext(),
  component: EmbedDrawingPage,
  pendingComponent: LoadingState,
})

function EmbedThemeSync({ theme }: { theme?: "light" | "dark" }) {
  if (theme) {
    return <FixedTheme theme={theme} />
  }
  return <StoredTheme />
}

function FixedTheme({ theme }: { theme: "light" | "dark" }) {
  useApplyTheme(theme)
  return null
}

function StoredTheme() {
  useStoredTheme()
  return null
}

function EmbedDrawingPage() {
  const { id } = Route.useParams()
  const { theme } = Route.useSearch()
  const embed = Route.useLoaderData()
  const router = useRouter()

  const postToParent = useCallback(
    (message: EmbedToParentMessage, explicitOrigin?: string) => {
      if (window.parent === window) return
      const targetOrigin =
        explicitOrigin &&
        isAllowedParentOrigin(
          explicitOrigin,
          embed.allowedParentOrigins,
          window.location.origin,
        )
          ? explicitOrigin
          : resolveParentTargetOrigin(
              document.referrer,
              embed.allowedParentOrigins,
              window.location.origin,
            )
      if (!targetOrigin) return
      window.parent.postMessage(message, targetOrigin)
    },
    [embed.allowedParentOrigins],
  )

  return (
    <>
      <EmbedThemeSync theme={theme} />
      {!embed.signedIn ? (
        <EmbedSignInGate
          oidcOnly={embed.oidcOnly}
          onSignedIn={() => void router.invalidate()}
        />
      ) : (
        <EmbedDrawingBody
          drawingId={id}
          allowedParentOrigins={embed.allowedParentOrigins}
          postToParent={postToParent}
        />
      )}
    </>
  )
}

function EmbedSignInGate({
  oidcOnly,
  onSignedIn,
}: {
  oidcOnly: boolean
  onSignedIn: () => void
}) {
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (
        typeof event.data === "object" &&
        event.data !== null &&
        (event.data as { type?: string }).type ===
          EMBED_MESSAGE_TYPES.authComplete
      ) {
        onSignedIn()
      }
    }
    const onFocus = () => onSignedIn()
    const onVisibility = () => {
      if (document.visibilityState === "visible") onSignedIn()
    }
    window.addEventListener("message", onMessage)
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("message", onMessage)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [onSignedIn])

  const openSignInPopup = () => {
    const loginUrl = `/login?${new URLSearchParams({ redirect: "/embed/auth-complete" })}`
    const popup = window.open(
      loginUrl,
      "nyxcalidraw-embed-login",
      "width=520,height=680,popup=yes",
    )
    if (!popup) {
      window.open(loginUrl, "_blank", "noopener,noreferrer")
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm space-y-5 rounded-lg border border-border bg-card p-6 text-center shadow-xs">
        <Mark className="mx-auto h-8 w-8 text-iris" />
        <div className="space-y-1.5">
          <h1 className="text-base font-semibold text-foreground">
            {m.embed_signin_title()}
          </h1>
          <p className="text-sm text-muted-foreground">
            {m.embed_signin_subtitle()}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Button type="button" onClick={openSignInPopup} className="w-full">
            {m.embed_signin_button()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onSignedIn}
            className="w-full"
          >
            {m.embed_signin_retry()}
          </Button>
        </div>
        {!oidcOnly && (
          <div className="border-t border-border pt-4 text-left">
            <SignInForm onSignedIn={onSignedIn} />
          </div>
        )}
      </div>
    </div>
  )
}

function EmbedDrawingBody({
  drawingId,
  allowedParentOrigins,
  postToParent,
}: {
  drawingId: string
  allowedParentOrigins: readonly string[]
  postToParent: (message: EmbedToParentMessage, explicitOrigin?: string) => void
}) {
  const { data: drawing, isPending } = useQuery(drawingQueryOptions(drawingId))
  const flushRef = useRef<(() => Promise<EmbedFlushResult>) | null>(null)

  useDocumentTitle(drawing?.name)

  const registerFlush = useCallback(
    (flush: () => Promise<EmbedFlushResult>) => {
      flushRef.current = flush
      return () => {
        if (flushRef.current === flush) flushRef.current = null
      }
    },
    [],
  )

  const isTrashed = drawing?.deletedAt != null
  const isMissing = !isPending && drawing === null

  useEffect(() => {
    if (isPending) return
    if (isMissing) {
      postToParent({
        type: EMBED_MESSAGE_TYPES.unavailable,
        drawingId,
        reason: "not_found",
      })
      return
    }
    if (isTrashed) {
      postToParent({
        type: EMBED_MESSAGE_TYPES.unavailable,
        drawingId,
        reason: "trashed",
      })
      return
    }
    postToParent({
      type: EMBED_MESSAGE_TYPES.ready,
      drawingId,
    })
  }, [isPending, isMissing, isTrashed, drawingId, postToParent])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !isAllowedParentOrigin(
          event.origin,
          allowedParentOrigins,
          window.location.origin,
        )
      ) {
        return
      }
      const req = parseFlushRequest(event.data, drawingId)
      if (!req) return

      const run = async () => {
        try {
          const flush = flushRef.current
          if (!flush) {
            postToParent(
              {
                type: EMBED_MESSAGE_TYPES.flushed,
                requestId: req.requestId,
                drawingId,
                ok: false,
                error: "Canvas is not ready yet",
              },
              event.origin,
            )
            return
          }
          const result = await flush()
          postToParent(
            {
              type: EMBED_MESSAGE_TYPES.flushed,
              requestId: req.requestId,
              drawingId,
              ok: true,
              empty: result.empty,
              name: result.name,
            },
            event.origin,
          )
        } catch (error) {
          postToParent(
            {
              type: EMBED_MESSAGE_TYPES.flushed,
              requestId: req.requestId,
              drawingId,
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Failed to save drawing",
            },
            event.origin,
          )
        }
      }
      void run()
    }

    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [allowedParentOrigins, drawingId, postToParent])

  if (isPending) return <LoadingState />

  if (isMissing || isTrashed) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background p-6 text-center">
        <div className="max-w-sm space-y-2 rounded-lg border border-border bg-card p-6">
          <Mark className="mx-auto h-7 w-7 text-muted-foreground" />
          <h1 className="text-base font-semibold text-foreground">
            {m.embed_unavailable_title()}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isTrashed
              ? m.embed_unavailable_trashed()
              : m.embed_unavailable_missing()}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <Suspense fallback={<LoadingState />}>
        <DrawingCanvas
          key={drawingId}
          drawingId={drawingId}
          embedded
          onRegisterFlush={registerFlush}
        />
      </Suspense>
    </div>
  )
}
