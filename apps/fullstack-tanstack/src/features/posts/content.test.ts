import { describe, expect, it } from "vitest"
import {
  buildExcerpt,
  extractText,
  readingTimeMinutes,
  slugify,
  validateContent,
} from "./content"

const sampleLexicalDoc = (text: string, extraChildren: unknown[] = []) =>
  JSON.stringify({
    root: {
      type: "root",
      version: 1,
      children: [
        {
          type: "paragraph",
          version: 1,
          children: [
            {
              type: "text",
              version: 1,
              text,
            },
            ...extraChildren,
          ],
        },
      ],
    },
  })

describe("post content utilities", () => {
  it("validates valid Lexical JSON and safe URLs", () => {
    const content = sampleLexicalDoc("Hello world", [
      { type: "link", url: "https://example.com", children: [] },
      { type: "image", src: "/api/media/123/file" },
    ])
    expect(validateContent(content)).toBe(content)
  })

  it("rejects unsafe javascript: URLs in links and images", () => {
    const unsafeLink = sampleLexicalDoc("Bad link", [
      { type: "link", url: "javascript:alert(1)", children: [] },
    ])
    expect(() => validateContent(unsafeLink)).toThrow(/unsafe URL/i)

    const unsafeImg = sampleLexicalDoc("Bad img", [
      { type: "image", src: "javascript:alert(1)" },
    ])
    expect(() => validateContent(unsafeImg)).toThrow(/unsafe URL/i)

    const protocolRelative = sampleLexicalDoc("Bad relative", [
      { type: "link", url: "//evil.com/phish", children: [] },
    ])
    expect(() => validateContent(protocolRelative)).toThrow(/unsafe URL/i)
  })

  it("rejects non-Lexical or invalid JSON", () => {
    expect(() => validateContent("not json")).toThrow(/valid JSON/i)
    expect(() => validateContent("{}")).toThrow(/Lexical root/i)
  })

  it("extracts plain text, builds excerpt, and estimates reading time", () => {
    const longText = Array.from({ length: 250 }, (_, i) => `word${i}`).join(" ")
    const doc = sampleLexicalDoc(longText)
    const text = extractText(doc)

    expect(text).toContain("word0")
    expect(text).toContain("word249")

    const excerpt = buildExcerpt(text, 50)
    expect(excerpt).not.toBeNull()
    expect(excerpt?.endsWith("…")).toBe(true)
    expect((excerpt?.length ?? 0) <= 51).toBe(true)

    expect(readingTimeMinutes(text)).toBe(2)
    expect(readingTimeMinutes("")).toBe(1)
  })

  it("slugifies category names cleanly", () => {
    expect(slugify("  Web & Mobile Dev! ")).toBe("web-mobile-dev")
  })
})
