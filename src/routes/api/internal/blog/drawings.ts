import { createFileRoute } from "@tanstack/react-router"
import { db } from "@/db"
import { env } from "@/env"
import {
  handleBlogCreateDrawing,
  handleBlogListDrawings,
} from "@/features/blog/internal-api"

export const Route = createFileRoute("/api/internal/blog/drawings")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleBlogListDrawings(db, request, env.NYXTA_BLOG_SECRET),
      POST: ({ request }) =>
        handleBlogCreateDrawing(db, request, env.NYXTA_BLOG_SECRET),
    },
  },
})
