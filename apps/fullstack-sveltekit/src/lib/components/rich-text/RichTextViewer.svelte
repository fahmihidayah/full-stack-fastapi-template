<script lang="ts">
  import { createEditor, type LexicalEditor } from "lexical"
  import { registerRichText } from "@lexical/rich-text"
  import { cn } from "#lib/utils"
  import { RICH_TEXT_NODES } from "./nodes"
  import { editorTheme } from "./theme"

  let {
    content,
    namespace = "rich-text-viewer",
    class: className = "",
    testId = "rich-text-content",
  }: {
    content: string
    namespace?: string
    class?: string
    testId?: string
  } = $props()

  let rootEl: HTMLDivElement | undefined = $state()

  $effect(() => {
    if (!rootEl) return

    const editor: LexicalEditor = createEditor({
      namespace,
      editable: false,
      theme: editorTheme,
      nodes: RICH_TEXT_NODES,
      onError: (error: Error) => {
        console.error("[RichTextViewer]", error)
      },
    })

    editor.setRootElement(rootEl)
    const unregisterRichText = registerRichText(editor)

    if (content) {
      try {
        const parsed = editor.parseEditorState(content)
        editor.setEditorState(parsed)
      } catch (err) {
        console.error("[RichTextViewer] Failed to parse content:", err)
      }
    }

    return () => {
      unregisterRichText()
      editor.setRootElement(null)
    }
  })
</script>

<div
  bind:this={rootEl}
  data-testid={testId}
  class={cn("rich-text-content outline-none", className)}
></div>
