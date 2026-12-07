export const MAX_CONTENT_LENGTH = 1_000_000
export const EXCERPT_LENGTH = 200
export const WORDS_PER_MINUTE = 200

const ALLOWED_URL_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"])
const URL_KEYS_BY_NODE_TYPE: Record<string, string> = {
  link: "url",
  autolink: "url",
  image: "src",
}
const INLINE_ELEMENT_TYPES = new Set(["link", "autolink"])

function isSafeUrl(value: unknown): boolean {
  if (typeof value !== "string") return false
  const stripped = value.trim()
  if (!stripped) return false

  // Relative URLs (starting with /, ./, ../, #) are allowed
  if (
    stripped.startsWith("/") ||
    stripped.startsWith("./") ||
    stripped.startsWith("../") ||
    stripped.startsWith("#")
  ) {
    return true
  }

  try {
    const parsed = new URL(stripped)
    return ALLOWED_URL_SCHEMES.has(parsed.protocol.toLowerCase())
  } catch {
    // Reject strings with an explicit scheme like javascript: or data:
    return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(stripped)
  }
}

export function validateContent(content: string): string {
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new Error(
      `Content exceeds maximum length of ${MAX_CONTENT_LENGTH} characters`,
    )
  }

  let data: unknown
  try {
    data = JSON.parse(content)
  } catch {
    throw new Error("Content must be valid JSON")
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("Content must be a JSON object")
  }

  const root = (data as Record<string, unknown>).root
  if (
    typeof root !== "object" ||
    root === null ||
    Array.isArray(root) ||
    (root as Record<string, unknown>).type !== "root"
  ) {
    throw new Error("Content must contain a valid Lexical root node")
  }

  if (!Array.isArray((root as Record<string, unknown>).children)) {
    throw new Error("Lexical root node must contain a children list")
  }

  const stack: Array<Record<string, unknown>> = [
    root as Record<string, unknown>,
  ]
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) continue
    const nodeType = node.type
    if (typeof nodeType === "string" && nodeType in URL_KEYS_BY_NODE_TYPE) {
      const urlKey = URL_KEYS_BY_NODE_TYPE[nodeType]
      if (!isSafeUrl(node[urlKey])) {
        throw new Error(
          `Node of type '${nodeType}' contains an invalid or unsafe URL`,
        )
      }
    }

    if ("children" in node) {
      const children = node.children
      if (!Array.isArray(children)) {
        throw new Error("Lexical node children must be a list")
      }
      for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i]
        if (
          typeof child !== "object" ||
          child === null ||
          Array.isArray(child)
        ) {
          throw new Error("Lexical node children must be objects")
        }
        stack.push(child as Record<string, unknown>)
      }
    }
  }

  return content
}

export function extractText(content: string): string {
  let data: unknown
  try {
    data = JSON.parse(content)
  } catch {
    return ""
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return ""
  }
  const root = (data as Record<string, unknown>).root
  if (typeof root !== "object" || root === null || Array.isArray(root)) {
    return ""
  }

  const parts: string[] = []
  const stack: Array<Record<string, unknown> | string> = [
    root as Record<string, unknown>,
  ]

  while (stack.length > 0) {
    const item = stack.pop()
    if (item === undefined) continue
    if (typeof item === "string") {
      parts.push(item)
      continue
    }

    const nodeType = item.type
    const text = item.text
    if (typeof text === "string") {
      parts.push(text)
    } else if (nodeType === "linebreak") {
      parts.push(" ")
    }

    const children = item.children
    if (Array.isArray(children)) {
      const isBlock =
        typeof nodeType !== "string" || !INLINE_ELEMENT_TYPES.has(nodeType)
      if (isBlock) {
        parts.push(" ")
        stack.push(" ")
      }
      for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i]
        if (
          typeof child === "object" &&
          child !== null &&
          !Array.isArray(child)
        ) {
          stack.push(child as Record<string, unknown>)
        }
      }
    }
  }

  return parts.join("").replace(/\s+/g, " ").trim()
}

export function buildExcerpt(
  text: string,
  length: number = EXCERPT_LENGTH,
): string | null {
  if (!text) return null
  if (text.length <= length) return text

  let truncated = text.slice(0, length)
  const lastSpace = truncated.lastIndexOf(" ")
  if (lastSpace > 0) {
    truncated = truncated.slice(0, lastSpace)
  }
  truncated = truncated.replace(/[ ,.;:]+$/, "")
  return `${truncated}…`
}

export function readingTimeMinutes(text: string): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE))
}

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}
