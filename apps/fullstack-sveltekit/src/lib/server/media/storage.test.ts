import { describe, expect, it } from "vitest"
import { buildStorageKey, getMediaUrl, sanitizeFilename } from "./storage"

describe("media storage utilities", () => {
  it("sanitizes unsafe filenames", () => {
    expect(sanitizeFilename("../../my photo (1).png")).toBe("my-photo-1-.png")
  })

  it("builds YYYY/MM/uuid.ext storage keys", () => {
    const key = buildStorageKey("banner.PNG")
    expect(key).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]+\.png$/)
  })

  it("returns relative API media URL by default", () => {
    expect(getMediaUrl("abc-123")).toBe("/api/media/abc-123/file")
  })
})
