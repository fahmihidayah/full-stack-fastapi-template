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
import { $dfs } from "@lexical/utils"
import { $getRoot, type EditorState } from "lexical"
import { cn } from "@/lib/utils"
import { FloatingToolbarPlugin } from "./FloatingToolbarPlugin"
import { $isImageNode } from "./ImageNode"
import { ImagesPlugin } from "./ImagesPlugin"
import { LinkDialogPlugin } from "./LinkDialogPlugin"
import { RICH_TEXT_NODES } from "./nodes"
import { type ImageUploadHandler, ToolbarPlugin } from "./ToolbarPlugin"
import { editorTheme } from "./theme"
import { isSafeUrl } from "./urls"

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

export interface RichTextChange {
  content: string
  isEmpty: boolean
}

export interface RichTextEditorProps {
  initialContent?: string | null
  onChange: (change: RichTextChange) => void
  onImageUpload?: ImageUploadHandler
  placeholder?: string
  ariaLabel?: string
  namespace?: string
  className?: string
  testId?: string
}

export function RichTextEditor({
  initialContent,
  onChange,
  onImageUpload,
  placeholder,
  ariaLabel,
  namespace = "rich-text-editor",
  className,
  testId = "rich-text-editor",
}: RichTextEditorProps) {
  const initialConfig = {
    namespace,
    theme: editorTheme,
    nodes: RICH_TEXT_NODES,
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
      <ToolbarPlugin onImageUpload={onImageUpload} />
      <div className="relative min-h-[360px]">
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              data-testid={testId}
              aria-label={ariaLabel ?? placeholder}
              className={cn(
                "rich-text-content min-h-[360px] outline-none",
                className,
              )}
            />
          }
          placeholder={
            placeholder ? (
              <div className="rich-text-content pointer-events-none absolute top-0 left-0 select-none text-muted-foreground/60">
                {placeholder}
              </div>
            ) : null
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
