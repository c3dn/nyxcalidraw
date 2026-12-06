import { createFileRoute } from "@tanstack/react-router"
import { useEffect } from "react"
import { Mark } from "@/components/identity"
import { EMBED_MESSAGE_TYPES } from "@/features/blog/embed-protocol"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/embed/auth-complete")({
  ssr: false,
  component: EmbedAuthCompletePage,
})

function EmbedAuthCompletePage() {
  useEffect(() => {
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(
          { type: EMBED_MESSAGE_TYPES.authComplete },
          window.location.origin,
        )
        window.close()
      }
    } catch {
      // If browser blocks closing, the user can close the tab manually.
    }
  }, [])

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-center">
      <div className="max-w-sm space-y-3">
        <Mark className="mx-auto h-8 w-8 text-iris" />
        <h1 className="text-base font-semibold text-foreground">
          {m.embed_auth_complete_title()}
        </h1>
        <p className="text-sm text-muted-foreground">
          {m.embed_auth_complete_hint()}
        </p>
      </div>
    </div>
  )
}
