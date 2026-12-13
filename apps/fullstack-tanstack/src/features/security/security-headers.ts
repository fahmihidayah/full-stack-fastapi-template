import { createMiddleware } from "@tanstack/react-start"

export function buildContentSecurityPolicy(isProduction: boolean): string {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "style-src 'self' 'unsafe-inline'",
    isProduction
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    isProduction
      ? "connect-src 'self' https:"
      : "connect-src 'self' ws: wss: http: https:",
    "form-action 'self'",
  ]
  return directives.join("; ")
}

function isProductionRuntime(): boolean {
  return typeof process !== "undefined" && process.env?.NODE_ENV === "production"
}

export function getSecurityHeaders(
  isProduction: boolean = isProductionRuntime(),
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Security-Policy": buildContentSecurityPolicy(isProduction),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  }

  if (isProduction) {
    headers["Strict-Transport-Security"] =
      "max-age=31536000; includeSubDomains"
  }

  return headers
}

export function applySecurityHeaders(
  headers: Headers,
  isProduction: boolean = isProductionRuntime(),
): void {
  const securityHeaders = getSecurityHeaders(isProduction)
  for (const [key, value] of Object.entries(securityHeaders)) {
    if (!headers.has(key)) {
      headers.set(key, value)
    }
  }
}

export const securityHeadersMiddleware = createMiddleware({
  type: "request",
}).server(async ({ next }) => {
  const result = await next()
  applySecurityHeaders(result.response.headers)
  return result
})
