const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:'])
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) {
    return false
  }
  const schemeMatch = SCHEME_RE.exec(trimmed)
  if (!schemeMatch) {
    // Relative URL (e.g. /api/v1/media/..., #anchor, ./path)
    return !trimmed.startsWith('//')
  }
  return ALLOWED_SCHEMES.has(`${schemeMatch[1].toLowerCase()}:`)
}

export function normalizeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  const schemeMatch = SCHEME_RE.exec(trimmed)
  if (schemeMatch) {
    return ALLOWED_SCHEMES.has(`${schemeMatch[1].toLowerCase()}:`) ? trimmed : null
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return trimmed.startsWith('//') ? null : trimmed
  }
  if (EMAIL_RE.test(trimmed)) {
    return `mailto:${trimmed}`
  }
  const candidate = `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (!parsed.hostname.includes('.')) {
      return null
    }
    return candidate
  } catch {
    return null
  }
}

let configuredMediaBaseUrl = ''

export function setMediaBaseUrl(url: string | undefined): void {
  configuredMediaBaseUrl = (url ?? '').replace(/\/+$/, '')
}

export function resolveMediaUrl(url: string): string {
  if (url.startsWith('/') && !url.startsWith('//')) {
    const base = configuredMediaBaseUrl || (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
    return `${base}${url}`
  }
  return url
}
