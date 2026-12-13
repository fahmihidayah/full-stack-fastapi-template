export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
])

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
}

/**
 * Detect raster image MIME type strictly from binary magic bytes.
 * Explicitly rejects HTML, SVG, scripts, and polyglots.
 */
export function detectImageMimeType(bytes: Uint8Array): string | null {
  if (bytes.length < 12) {
    return null
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png"
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg"
  }

  // GIF: "GIF87a" or "GIF89a"
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif"
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp"
  }

  // AVIF: ISO Base Media File Format "ftyp" box with "avif" or "avis" brand
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69 &&
    (bytes[11] === 0x66 || bytes[11] === 0x73)
  ) {
    return "image/avif"
  }

  return null
}

export interface ValidatedImageUpload {
  contentType: string
  extension: string
}

export function validateImageUpload({
  bytes,
  claimedMimeType,
  maxBytes,
}: {
  bytes: Uint8Array
  claimedMimeType?: string
  maxBytes: number
}): ValidatedImageUpload {
  if (bytes.byteLength === 0) {
    throw new Error("Uploaded file is empty")
  }
  if (bytes.byteLength > maxBytes) {
    throw new Error(
      `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))}MB`,
    )
  }

  const normalizedClaim = claimedMimeType?.split(";")[0]?.trim().toLowerCase()
  if (normalizedClaim && !ALLOWED_IMAGE_MIME_TYPES.has(normalizedClaim)) {
    throw new Error(
      "Unsupported file type. Allowed image formats: JPEG, PNG, WebP, GIF, AVIF",
    )
  }

  const detectedMime = detectImageMimeType(bytes)
  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
    throw new Error(
      "Invalid image content. File signature does not match an allowed raster image format",
    )
  }

  return {
    contentType: detectedMime,
    extension: EXTENSION_BY_MIME[detectedMime] ?? ".bin",
  }
}
