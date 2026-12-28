import type { EditorThemeClasses } from "lexical"

export const editorTheme: EditorThemeClasses = {
  paragraph: "pc-p",
  heading: {
    h1: "pc-h1",
    h2: "pc-h2",
    h3: "pc-h3",
    h4: "pc-h4",
    h5: "pc-h5",
    h6: "pc-h6",
  },
  text: {
    bold: "pc-bold",
    italic: "pc-italic",
    underline: "pc-underline",
    strikethrough: "pc-strike",
    underlineStrikethrough: "pc-underline-strike",
    code: "pc-inline-code",
  },
  link: "pc-link",
  code: "pc-code-block",
  image: "pc-image",
}
