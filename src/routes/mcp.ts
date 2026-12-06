import { createFileRoute } from "@tanstack/react-router"
import { mcpPreflight } from "@/features/oauth/endpoints"
import { mcpHandler } from "./api/mcp"

// Canonical short MCP endpoint (/mcp), identical to /api/mcp.
export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      GET: ({ request }) => mcpHandler(request, "/mcp"),
      POST: ({ request }) => mcpHandler(request, "/mcp"),
      DELETE: ({ request }) => mcpHandler(request, "/mcp"),
      OPTIONS: mcpPreflight,
    },
  },
})
