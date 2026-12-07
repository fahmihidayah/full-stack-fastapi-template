import { describe, expect, it } from "vitest"
import {
  generateNewAccountEmail,
  generateResetPasswordEmail,
  generateTestEmail,
} from "./service"

describe("email template rendering (packages/react-email)", () => {
  it("renders test email HTML", async () => {
    const result = await generateTestEmail("alice@example.com")
    expect(result.subject).toContain("Test email")
    expect(result.htmlContent).toContain("alice@example.com")
    expect(result.htmlContent).toContain("test email")
  })

  it("renders password recovery email HTML", async () => {
    const resetUrl = "http://localhost:3000/reset-password?token=abc123"
    const result = await generateResetPasswordEmail({
      email: "bob@example.com",
      resetUrl,
    })
    expect(result.subject).toContain("Password recovery")
    expect(result.subject).toContain("bob@example.com")
    expect(result.htmlContent).toContain(resetUrl)
  })

  it("renders new account email HTML", async () => {
    const result = await generateNewAccountEmail({
      username: "charlie@example.com",
      password: "secret-password-123",
    })
    expect(result.subject).toContain("New account")
    expect(result.htmlContent).toContain("charlie@example.com")
    expect(result.htmlContent).toContain("secret-password-123")
  })
})
