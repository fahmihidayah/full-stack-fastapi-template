import { describe, expect, it } from "vitest"
import { validateGoogleAuthEnv } from "@/env"

describe("Google OAuth environment validation", () => {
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
})
