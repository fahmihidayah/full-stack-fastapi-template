import { createCsrfMiddleware, createStart } from "@tanstack/react-start"
import { securityHeadersMiddleware } from "@/features/security/security-headers"

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
})

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, csrfMiddleware],
}))
