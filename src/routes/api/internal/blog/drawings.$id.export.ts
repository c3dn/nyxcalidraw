import { createFileRoute } from "@tanstack/react-router"
import { db } from "@/db"
import { env } from "@/env"
import { handleBlogExportDrawing } from "@/features/blog/internal-api"

export const Route = createFileRoute("/api/internal/blog/drawings/$id/export")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleBlogExportDrawing(db, request, params.id, env.NYXTA_BLOG_SECRET),
    },
  },
})
