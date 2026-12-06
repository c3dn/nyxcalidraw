import { createFileRoute } from "@tanstack/react-router"
import {
  preflight,
  protectedResourceMetadata,
} from "@/features/oauth/endpoints"

// /mcp's metadata (RFC 9728), named in its 401.
export const Route = createFileRoute(
  "/.well-known/oauth-protected-resource/mcp",
)({
  server: {
    handlers: {
      GET: ({ request }) => protectedResourceMetadata(request, "/mcp"),
      OPTIONS: preflight,
    },
  },
})
