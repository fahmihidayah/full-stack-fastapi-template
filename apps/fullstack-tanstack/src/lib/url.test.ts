import { describe, expect, it } from "vitest"
import { isSafeUrl } from "@/lib/url"

describe("isSafeUrl", () => {
  it("allows safe schemes and relative paths", () => {
    expect(isSafeUrl("https://example.com/docs")).toBe(true)
    expect(isSafeUrl("http://localhost:3000/page")).toBe(true)
    expect(isSafeUrl("mailto:user@example.com")).toBe(true)
    expect(isSafeUrl("tel:+1234567890")).toBe(true)
    expect(isSafeUrl("/api/media/123/file")).toBe(true)
    expect(isSafeUrl("./relative")).toBe(true)
    expect(isSafeUrl("#section")).toBe(true)
  })

  it("rejects dangerous schemes and protocol-relative URLs", () => {
    expect(isSafeUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeUrl("JAVASCRIPT:alert(1)")).toBe(false)
    expect(isSafeUrl("data:text/html,<script>alert(1)</script>")).toBe(false)
    expect(isSafeUrl("vbscript:msgbox(1)")).toBe(false)
    expect(isSafeUrl("//evil.com/phish")).toBe(false)
    expect(isSafeUrl("")).toBe(false)
    expect(isSafeUrl("   ")).toBe(false)
    expect(isSafeUrl(null)).toBe(false)
  })
})
