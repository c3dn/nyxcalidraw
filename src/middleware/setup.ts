import { redirect } from "@tanstack/react-router"
import { createMiddleware } from "@tanstack/react-start"
import { env } from "@/env"
import { getUserCount } from "@/features/admin/server"

export const setupMiddleware = createMiddleware().server(async ({ next }) => {
  if (env.OIDC_ONLY) return await next()
  const userCount = await getUserCount()
  if (userCount === 0) {
    throw redirect({ to: "/setup" })
  }
  return await next()
})
