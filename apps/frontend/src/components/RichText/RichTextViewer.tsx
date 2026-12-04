import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { cn } from "@/lib/utils"
import { RICH_TEXT_NODES } from "./nodes"
import { editorTheme } from "./theme"

export interface RichTextViewerProps {
  content: string
  namespace?: string
  className?: string
  testId?: string
}

export function RichTextViewer({
  content,
  namespace = "rich-text-viewer",
  className,
  testId = "rich-text-content",
}: RichTextViewerProps) {
  const initialConfig = {
    namespace,
    editable: false,
    theme: editorTheme,
    nodes: RICH_TEXT_NODES,
    editorState: content,
    onError: (error: Error) => {
      throw error
    },
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <RichTextPlugin
        contentEditable={
          <ContentEditable
            data-testid={testId}
            className={cn("rich-text-content outline-none", className)}
          />
        }
        placeholder={null}
        ErrorBoundary={LexicalErrorBoundary}
      />
    </LexicalComposer>
  )
}
