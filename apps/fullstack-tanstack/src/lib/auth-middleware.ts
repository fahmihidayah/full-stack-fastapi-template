import { createMiddleware } from "@tanstack/react-start"
import { requireAdminSession, requireSession } from "@/lib/auth-session"

export const authMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const session = await requireSession()
    return next({
      context: { session },
    })
  },
)

export const adminMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const session = await requireAdminSession()
    return next({
      context: { session },
    })
  },
)
