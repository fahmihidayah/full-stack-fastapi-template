import { describe, expect, it } from "vitest"
import {
  validateGoogleAuthEnv,
  validateProductionEnv,
  validateSmtpEnv,
} from "@/env"

describe("environment validation", () => {
  it("allows empty credentials when GOOGLE_AUTH_ENABLED is false", () => {
    expect(() =>
      validateGoogleAuthEnv({
        GOOGLE_AUTH_ENABLED: false,
        GOOGLE_CLIENT_ID: undefined,
        GOOGLE_CLIENT_SECRET: undefined,
      }),
    ).not.toThrow()
  })

  it("throws when GOOGLE_AUTH_ENABLED is true and credentials are missing", () => {
    expect(() =>
      validateGoogleAuthEnv({
        GOOGLE_AUTH_ENABLED: true,
        GOOGLE_CLIENT_ID: undefined,
        GOOGLE_CLIENT_SECRET: undefined,
      }),
    ).toThrow(/GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required/i)

    expect(() =>
      validateGoogleAuthEnv({
        GOOGLE_AUTH_ENABLED: true,
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: undefined,
      }),
    ).toThrow(/GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required/i)
  })

  it("passes when GOOGLE_AUTH_ENABLED is true with both credentials", () => {
    expect(() =>
      validateGoogleAuthEnv({
        GOOGLE_AUTH_ENABLED: true,
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: "client-secret",
      }),
    ).not.toThrow()
  })

  it("requires SMTP_USER and SMTP_PASSWORD to be paired", () => {
    expect(() => validateSmtpEnv({})).not.toThrow()
    expect(() =>
      validateSmtpEnv({ SMTP_USER: "user", SMTP_PASSWORD: "secret" }),
    ).not.toThrow()
    expect(() => validateSmtpEnv({ SMTP_USER: "user" })).toThrow(
      /SMTP_USER and SMTP_PASSWORD/i,
    )
    expect(() => validateSmtpEnv({ SMTP_PASSWORD: "secret" })).toThrow(
      /SMTP_USER and SMTP_PASSWORD/i,
    )
  })

  it("enforces strong secrets and non-default admin password in production", () => {
    expect(() =>
      validateProductionEnv({
        NODE_ENV: "development",
        BETTER_AUTH_SECRET: "short-dev-secret-16",
        FIRST_SUPERUSER_PASSWORD: "changethis",
      }),
    ).not.toThrow()

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "too-short-secret",
        FIRST_SUPERUSER_PASSWORD: "strong-password-123",
      }),
    ).toThrow(/at least 32 characters/i)

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "a-very-strong-production-secret-key-32-chars",
        FIRST_SUPERUSER_PASSWORD: "changethis",
      }),
    ).toThrow(/must not use the default value/i)

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "a-very-strong-production-secret-key-32-chars",
        FIRST_SUPERUSER_PASSWORD: "strong-password-123",
      }),
    ).not.toThrow()
  })
})
