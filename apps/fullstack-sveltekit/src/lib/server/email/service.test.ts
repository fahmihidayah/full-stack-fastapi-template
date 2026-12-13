import { describe, expect, it } from "vitest"
import {
  escapeHtml,
  generateNewAccountEmail,
  generateResetPasswordEmail,
  generateTestEmail,
} from "./service"

describe("email service (Option A pre-exported React Email templates)", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    )
  })

  it("renders test email with interpolated recipient", () => {
    const email = generateTestEmail("alice@example.com")
    expect(email.subject).toContain("Test email")
    expect(email.htmlContent).toContain("alice@example.com")
    expect(email.htmlContent).not.toContain("{{ email }}")
  })

  it("renders reset password email with safe escaped URL", () => {
    const email = generateResetPasswordEmail({
      email: "bob@example.com",
      resetUrl: "http://localhost:3002/reset-password?token=abc&x=1",
    })
    expect(email.subject).toContain("bob@example.com")
    expect(email.htmlContent).toContain("bob@example.com")
    expect(email.htmlContent).toContain("token=abc&amp;x=1")
    expect(email.htmlContent).not.toContain("{{ link }}")
  })

  it("renders new account email with credentials", () => {
    const email = generateNewAccountEmail({
      username: "charlie@example.com",
      password: "secret<123>",
    })
    expect(email.subject).toContain("charlie@example.com")
    expect(email.htmlContent).toContain("secret&lt;123&gt;")
    expect(email.htmlContent).not.toContain("{{ password }}")
  })
})
