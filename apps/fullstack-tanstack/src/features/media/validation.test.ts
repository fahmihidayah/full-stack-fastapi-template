import { describe, expect, it } from "vitest"
import {
  detectImageMimeType,
  validateImageUpload,
} from "@/features/media/validation"

const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
])
const JPEG_HEADER = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
])
const GIF_HEADER = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00,
])
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
])
const AVIF_HEADER = new Uint8Array([
  0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
])

describe("media validation", () => {
  it("detects allowed raster image signatures", () => {
    expect(detectImageMimeType(PNG_HEADER)).toBe("image/png")
    expect(detectImageMimeType(JPEG_HEADER)).toBe("image/jpeg")
    expect(detectImageMimeType(GIF_HEADER)).toBe("image/gif")
    expect(detectImageMimeType(WEBP_HEADER)).toBe("image/webp")
    expect(detectImageMimeType(AVIF_HEADER)).toBe("image/avif")
  })

  it("rejects HTML and SVG payloads even with spoofed image MIME types", () => {
    const htmlBytes = new TextEncoder().encode(
      "<html><script>alert(1)</script></html>",
    )
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
    )

    expect(detectImageMimeType(htmlBytes)).toBeNull()
    expect(detectImageMimeType(svgBytes)).toBeNull()

    expect(() =>
      validateImageUpload({
        bytes: htmlBytes,
        claimedMimeType: "text/html",
        maxBytes: 1024 * 1024,
      }),
    ).toThrow(/Unsupported file type/i)

    expect(() =>
      validateImageUpload({
        bytes: svgBytes,
        claimedMimeType: "image/svg+xml",
        maxBytes: 1024 * 1024,
      }),
    ).toThrow(/Unsupported file type/i)

    expect(() =>
      validateImageUpload({
        bytes: htmlBytes,
        claimedMimeType: "image/png",
        maxBytes: 1024 * 1024,
      }),
    ).toThrow(/Invalid image content/i)
  })

  it("rejects empty and oversized files", () => {
    expect(() =>
      validateImageUpload({
        bytes: new Uint8Array(),
        claimedMimeType: "image/png",
        maxBytes: 1024 * 1024,
      }),
    ).toThrow(/empty/i)

    expect(() =>
      validateImageUpload({
        bytes: PNG_HEADER,
        claimedMimeType: "image/png",
        maxBytes: 4,
      }),
    ).toThrow(/exceeds maximum/i)
  })

  it("returns canonical MIME type and extension for valid uploads", () => {
    const result = validateImageUpload({
      bytes: PNG_HEADER,
      claimedMimeType: "image/png",
      maxBytes: 1024 * 1024,
    })
    expect(result).toEqual({
      contentType: "image/png",
      extension: ".png",
    })
  })
})
