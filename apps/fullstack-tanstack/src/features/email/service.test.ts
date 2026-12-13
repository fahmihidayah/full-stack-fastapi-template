import { describe, expect, it } from "vitest"
import {
  escapeHtml,
  generateNewAccountEmail,
  generateResetPasswordEmail,
  generateTestEmail,
  generateVerificationEmail,
  htmlToPlainText,
  maskEmail,
} from "./service"

describe("email template rendering (packages/react-email)", () => {
  it("renders test email HTML and plain text fallback", async () => {
    const result = await generateTestEmail("alice@example.com")
    expect(result.subject).toContain("Test email")
    expect(result.htmlContent).toContain("alice@example.com")
    expect(result.htmlContent).toContain("test email")
    expect(result.textContent).toContain("alice@example.com")
    expect(result.textContent).not.toContain("<html")
  })

  it("renders password recovery email HTML and plain text fallback", async () => {
    const resetUrl = "http://localhost:3000/reset-password?token=abc123"
    const result = await generateResetPasswordEmail({
      email: "bob@example.com",
      resetUrl,
    })
    expect(result.subject).toContain("Password recovery")
    expect(result.subject).toContain("bob@example.com")
    expect(result.htmlContent).toContain(resetUrl)
    expect(result.textContent.length).toBeGreaterThan(0)
  })

  it("renders new account email HTML and plain text fallback", async () => {
    const result = await generateNewAccountEmail({
      username: "charlie@example.com",
      password: "secret-password-123",
    })
    expect(result.subject).toContain("New account")
    expect(result.htmlContent).toContain("charlie@example.com")
    expect(result.htmlContent).toContain("secret-password-123")
    expect(result.textContent).toContain("charlie@example.com")
  })

  it("escapes HTML in verification emails and provides plain text", () => {
    const result = generateVerificationEmail({
      emailTo: "<script>alert(1)</script>@example.com",
      verificationUrl: 'https://example.com/verify?t=1" onclick="alert(1)',
    })
    expect(result.htmlContent).not.toContain("<script>")
    expect(result.htmlContent).not.toContain('" onclick="')
    expect(result.htmlContent).toContain("&lt;script&gt;")
    expect(result.textContent).toContain("Verify your email")
  })

  it("masks emails for logging and strips HTML to plain text", () => {
    expect(maskEmail("alice@example.com")).toBe("al***@example.com")
    expect(maskEmail("a@example.com")).toBe("a***@example.com")
    expect(maskEmail("invalid")).toBe("***")
    expect(escapeHtml(`<b>"hi" & 'bye'</b>`)).toBe(
      "&lt;b&gt;&quot;hi&quot; &amp; &#39;bye&#39;&lt;/b&gt;",
    )
    expect(htmlToPlainText("<p>Hello <b>world</b></p>")).toBe("Hello world")
  })
})
