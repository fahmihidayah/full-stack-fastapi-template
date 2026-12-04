import { CodeNode } from "@lexical/code"
import { AutoLinkNode, LinkNode } from "@lexical/link"
import {
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  CODE,
  HEADING,
  INLINE_CODE,
  ITALIC_STAR,
  LINK,
} from "@lexical/markdown"
import { ClickableLinkPlugin } from "@lexical/react/LexicalClickableLinkPlugin"
import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin"
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin"
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin"
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { HeadingNode, QuoteNode } from "@lexical/rich-text"
import { $dfs } from "@lexical/utils"
import { $getRoot, type EditorState } from "lexical"
import { m } from "@/paraglide/messages"
import { FloatingToolbarPlugin } from "./FloatingToolbarPlugin"
import { $isImageNode, ImageNode } from "./ImageNode"
import { ImagesPlugin } from "./ImagesPlugin"
import { LinkDialogPlugin } from "./LinkDialogPlugin"
import { ToolbarPlugin } from "./ToolbarPlugin"
import { editorTheme } from "./theme"
import { isSafeUrl } from "./urls"

export const EDITOR_NODES = [
  HeadingNode,
  QuoteNode,
  CodeNode,
  LinkNode,
  AutoLinkNode,
  ImageNode,
]

export const EMPTY_DOCUMENT = JSON.stringify({
  root: {
    children: [
      {
        children: [],
        direction: null,
        format: "",
        indent: 0,
        type: "paragraph",
        version: 1,
      },
    ],
    direction: null,
    format: "",
    indent: 0,
    type: "root",
    version: 1,
  },
})

const MARKDOWN_TRANSFORMERS = [
  HEADING,
  CODE,
  INLINE_CODE,
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  ITALIC_STAR,
  LINK,
]

function $hasContent(): boolean {
  const root = $getRoot()
  if (root.getTextContent().trim().length > 0) {
    return true
  }
  for (const { node } of $dfs()) {
    if ($isImageNode(node)) {
      return true
    }
  }
  return false
}

export interface PostEditorChange {
  content: string
  isEmpty: boolean
}

export function PostEditor({
  initialContent,
  onChange,
}: {
  initialContent?: string | null
  onChange: (change: PostEditorChange) => void
}) {
  const initialConfig = {
    namespace: "post-editor",
    theme: editorTheme,
    nodes: EDITOR_NODES,
    editorState: initialContent ?? undefined,
    onError: (error: Error) => {
      throw error
    },
  }

  const handleChange = (editorState: EditorState) => {
    const isEmpty = !editorState.read($hasContent)
    const content = JSON.stringify(editorState.toJSON())
    onChange({ content, isEmpty })
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <ToolbarPlugin />
      <div className="relative min-h-[360px]">
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              data-testid="post-editor"
              aria-label={m.posts_body_placeholder()}
              className="post-content min-h-[360px] outline-none"
            />
          }
          placeholder={
            <div className="post-content pointer-events-none absolute top-0 left-0 select-none text-muted-foreground/60">
              {m.posts_body_placeholder()}
            </div>
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      <HistoryPlugin />
      <LinkPlugin validateUrl={isSafeUrl} />
      <ClickableLinkPlugin newTab />
      <MarkdownShortcutPlugin transformers={MARKDOWN_TRANSFORMERS} />
      <OnChangePlugin onChange={handleChange} ignoreSelectionChange />
      <ImagesPlugin />
      <LinkDialogPlugin />
      <FloatingToolbarPlugin />
    </LexicalComposer>
  )
}
