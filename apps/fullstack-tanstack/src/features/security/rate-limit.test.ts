import { beforeEach, describe, expect, it } from "vitest"
import {
  checkRateLimit,
  enforceRateLimit,
  getClientIp,
  resetRateLimitStore,
} from "@/features/security/rate-limit"

describe("rate limiting", () => {
  beforeEach(() => {
    resetRateLimitStore()
  })

  it("allows requests up to the limit and blocks excess requests", () => {
    const now = 1_000_000
    const r1 = checkRateLimit(
      { key: "test:ip", limit: 2, windowMs: 10_000, enabled: true },
      now,
    )
    const r2 = checkRateLimit(
      { key: "test:ip", limit: 2, windowMs: 10_000, enabled: true },
      now + 100,
    )
    const r3 = checkRateLimit(
      { key: "test:ip", limit: 2, windowMs: 10_000, enabled: true },
      now + 200,
    )

    expect(r1.allowed).toBe(true)
    expect(r1.remaining).toBe(1)
    expect(r2.allowed).toBe(true)
    expect(r2.remaining).toBe(0)
    expect(r3.allowed).toBe(false)
    expect(r3.retryAfterSeconds).toBe(10)
  })

  it("resets the bucket after the window expires", () => {
    const now = 2_000_000
    checkRateLimit(
      { key: "window:ip", limit: 1, windowMs: 5_000, enabled: true },
      now,
    )
    const blocked = checkRateLimit(
      { key: "window:ip", limit: 1, windowMs: 5_000, enabled: true },
      now + 1_000,
    )
    expect(blocked.allowed).toBe(false)

    const afterReset = checkRateLimit(
      { key: "window:ip", limit: 1, windowMs: 5_000, enabled: true },
      now + 5_001,
    )
    expect(afterReset.allowed).toBe(true)
  })

  it("throws when enforceRateLimit is exceeded", () => {
    enforceRateLimit({
      key: "enforce:ip",
      limit: 1,
      windowMs: 60_000,
      enabled: true,
    })
    expect(() =>
      enforceRateLimit({
        key: "enforce:ip",
        limit: 1,
        windowMs: 60_000,
        enabled: true,
      }),
    ).toThrow(/Too many requests/i)
  })

  it("extracts client IP from x-forwarded-for or x-real-ip", () => {
    expect(
      getClientIp(new Headers({ "x-forwarded-for": "203.0.113.1, 10.0.0.1" })),
    ).toBe("203.0.113.1")
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    )
    expect(getClientIp(new Headers())).toBe("unknown")
  })
})
