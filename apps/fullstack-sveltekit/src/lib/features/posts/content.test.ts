import { describe, expect, it } from "vitest"
import {
  buildExcerpt,
  extractText,
  readingTimeMinutes,
  slugify,
  validateContent,
} from "./content"

const SAMPLE_LEXICAL = JSON.stringify({
  root: {
    type: "root",
    version: 1,
    children: [
      {
        type: "paragraph",
        version: 1,
        children: [{ type: "text", text: "Hello SvelteKit world!" }],
      },
    ],
  },
})

describe("posts content utilities", () => {
  it("validates valid Lexical JSON", () => {
    expect(validateContent(SAMPLE_LEXICAL)).toBe(SAMPLE_LEXICAL)
  })

  it("rejects javascript: URLs in link nodes", () => {
    const malicious = JSON.stringify({
      root: {
        type: "root",
        children: [
          { type: "link", url: "javascript:alert(1)", children: [] },
        ],
      },
    })
    expect(() => validateContent(malicious)).toThrow(/unsafe URL/i)
  })

  it("extracts plain text, builds excerpt, and computes reading time", () => {
    const text = extractText(SAMPLE_LEXICAL)
    expect(text).toBe("Hello SvelteKit world!")
    expect(buildExcerpt(text, 12)).toBe("Hello…")
    expect(readingTimeMinutes(text)).toBe(1)
  })

  it("slugifies category names", () => {
    expect(slugify("  Hello World & Friends! ")).toBe("hello-world-friends")
  })
})
