import { describe, expect, it } from "vitest"
import { getServerErrorMessage } from "@/lib/errors"

describe("getServerErrorMessage", () => {
  it("extracts nested Better Auth body.message first", () => {
    expect(
      getServerErrorMessage(
        { body: { message: "Invalid credentials" }, message: "Outer" },
        "Fallback",
      ),
    ).toBe("Invalid credentials")
  })

  it("falls back to Error.message and then fallback string", () => {
    expect(getServerErrorMessage(new Error("Boom"), "Fallback")).toBe("Boom")
    expect(getServerErrorMessage(null, "Fallback")).toBe("Fallback")
    expect(getServerErrorMessage({}, "Fallback")).toBe("Fallback")
  })
})
