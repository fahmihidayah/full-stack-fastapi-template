import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { EDITOR_NODES } from "./PostEditor"
import { editorTheme } from "./theme"

export function PostViewer({ content }: { content: string }) {
  const initialConfig = {
    namespace: "post-viewer",
    editable: false,
    theme: editorTheme,
    nodes: EDITOR_NODES,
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
            data-testid="post-content"
            className="post-content outline-none"
          />
        }
        placeholder={null}
        ErrorBoundary={LexicalErrorBoundary}
      />
    </LexicalComposer>
  )
}
