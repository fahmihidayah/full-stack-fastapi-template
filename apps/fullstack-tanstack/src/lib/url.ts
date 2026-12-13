const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"])
const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/

export function isSafeUrl(value: unknown): boolean {
  if (typeof value !== "string") {
    return false
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }
  const schemeMatch = SCHEME_RE.exec(trimmed)
  if (!schemeMatch) {
    // Allow relative URLs (e.g. /api/media/..., ./path, ../path, #anchor)
    // but block protocol-relative URLs (//evil.com).
    return !trimmed.startsWith("//")
  }
  return ALLOWED_SCHEMES.has(`${schemeMatch[1].toLowerCase()}:`)
}
