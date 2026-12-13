import { describe, expect, it } from "vitest"
import { toUserPublic } from "@/lib/auth-session"

describe("toUserPublic", () => {
  it("maps admin and regular users cleanly", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z")
    expect(
      toUserPublic({
        id: "u1",
        email: "admin@example.com",
        name: "Admin User",
        role: "admin",
        banned: false,
        createdAt,
      }),
    ).toEqual({
      id: "u1",
      email: "admin@example.com",
      full_name: "Admin User",
      is_active: true,
      is_superuser: true,
      created_at: "2026-01-01T00:00:00.000Z",
    })

    expect(
      toUserPublic({
        id: "u2",
        email: "banned@example.com",
        name: "",
        role: "user",
        banned: true,
        createdAt: null,
      }),
    ).toEqual({
      id: "u2",
      email: "banned@example.com",
      full_name: null,
      is_active: false,
      is_superuser: false,
      created_at: null,
    })
  })
})
