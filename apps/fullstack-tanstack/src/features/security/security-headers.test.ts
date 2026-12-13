import { describe, expect, it } from "vitest"
import {
  applySecurityHeaders,
  buildContentSecurityPolicy,
  getSecurityHeaders,
} from "@/features/security/security-headers"

describe("security headers", () => {
  it("includes strict baseline headers in development without HSTS", () => {
    const headers = getSecurityHeaders(false)
    expect(headers["X-Content-Type-Options"]).toBe("nosniff")
    expect(headers["X-Frame-Options"]).toBe("DENY")
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin")
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin")
    expect(headers["Permissions-Policy"]).toContain("camera=()")
    expect(headers["Strict-Transport-Security"]).toBeUndefined()
    expect(headers["Content-Security-Policy"]).toContain("'unsafe-eval'")
  })

  it("enables HSTS and removes unsafe-eval in production", () => {
    const headers = getSecurityHeaders(true)
    expect(headers["Strict-Transport-Security"]).toBe(
      "max-age=31536000; includeSubDomains",
    )
    const csp = buildContentSecurityPolicy(true)
    expect(csp).not.toContain("'unsafe-eval'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
  })

  it("does not overwrite route-specific headers such as media sandbox CSP", () => {
    const responseHeaders = new Headers({
      "Content-Security-Policy": "sandbox; default-src 'none'",
    })
    applySecurityHeaders(responseHeaders, true)

    expect(responseHeaders.get("Content-Security-Policy")).toBe(
      "sandbox; default-src 'none'",
    )
    expect(responseHeaders.get("X-Content-Type-Options")).toBe("nosniff")
    expect(responseHeaders.get("X-Frame-Options")).toBe("DENY")
  })
})
