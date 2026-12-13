import { createEmptyHistoryState, registerHistory } from "@lexical/history"
import { $isLinkNode, $toggleLink, TOGGLE_LINK_COMMAND } from "@lexical/link"
import {
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  CODE,
  HEADING,
  INLINE_CODE,
  ITALIC_STAR,
  LINK,
  registerMarkdownShortcuts,
} from "@lexical/markdown"
import { registerRichText } from "@lexical/rich-text"
import {
  $dfs,
  $findMatchingParent,
  $insertNodeToNearestRoot,
  mergeRegister,
} from "@lexical/utils"
import {
  $createNodeSelection,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isRangeSelection,
  $setSelection,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  CLICK_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_LOW,
  createEditor,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  type LexicalEditor,
  SELECTION_CHANGE_COMMAND,
} from "lexical"
import {
  INSERT_IMAGE_COMMAND,
  type InsertImagePayload,
  OPEN_LINK_DIALOG_COMMAND,
} from "./commands"
import { $createImageNode, $isImageNode } from "./image-node"
import { RICH_TEXT_NODES } from "./nodes"
import {
  readSelectionSnapshot,
  type SelectionState,
} from "./selection"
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

export interface MountEditorCallbacks {
  getSelectionState: () => SelectionState
  onSelectionStateChange: (next: SelectionState) => void
  onContentChange: (content: string, isEmpty: boolean) => void
  onFloatingPositionChange: (pos: { top: number; left: number } | null) => void
  onOpenLinkDialog: (existingUrl: string) => void
  onEmptyChange: (empty: boolean) => void
}

export function mountRichTextEditor(
  rootEl: HTMLDivElement,
  options: {
    namespace: string
    initialContent: string | null
    callbacks: MountEditorCallbacks
  },
): { editor: LexicalEditor; destroy: () => void } {
  const { namespace, initialContent, callbacks } = options
  let selectedImageKey: string | null = null

  const editor = createEditor({
    namespace,
    editable: true,
    theme: editorTheme,
    nodes: RICH_TEXT_NODES,
    onError: (error: Error) => {
      console.error("[RichTextEditor]", error)
    },
  })

  editor.setRootElement(rootEl)

  if (initialContent) {
    try {
      const parsed = editor.parseEditorState(initialContent)
      editor.setEditorState(parsed)
      callbacks.onEmptyChange(!parsed.read($hasContent))
    } catch (err) {
      console.error("[RichTextEditor] Failed to parse initialContent:", err)
    }
  }

  function highlightSelectedImage(key: string | null) {
    for (const img of rootEl.querySelectorAll("img[data-lexical-image-key]")) {
      const imgKey = img.getAttribute("data-lexical-image-key")
      if (key && imgKey === key) {
        img.classList.add("ring-2", "ring-primary", "ring-offset-2")
      } else {
        img.classList.remove("ring-2", "ring-primary", "ring-offset-2")
      }
    }
  }

  function updateFloatingPosition() {
    if (typeof window === "undefined") return
    editor.getEditorState().read(() => {
      const sel = $getSelection()
      if (
        !$isRangeSelection(sel) ||
        sel.isCollapsed() ||
        sel.getTextContent().trim().length === 0 ||
        callbacks.getSelectionState().blockType === "code"
      ) {
        callbacks.onFloatingPositionChange(null)
        return
      }
      const domSel = window.getSelection()
      if (!domSel || domSel.rangeCount === 0) {
        callbacks.onFloatingPositionChange(null)
        return
      }
      const el = editor.getRootElement()
      if (!el?.contains(domSel.anchorNode) || !el.contains(domSel.focusNode)) {
        callbacks.onFloatingPositionChange(null)
        return
      }
      const rect = domSel.getRangeAt(0).getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) {
        callbacks.onFloatingPositionChange(null)
        return
      }
      const topAbove = rect.top - 52
      const top = topAbove < 16 ? rect.bottom + 8 : topAbove
      const left = Math.max(
        16,
        Math.min(window.innerWidth - 16, rect.left + rect.width / 2),
      )
      callbacks.onFloatingPositionChange({ top, left })
    })
  }

  const handleImageDelete = (event: KeyboardEvent) => {
    if (!selectedImageKey) return false
    const sel = $getSelection()
    if ($isNodeSelection(sel)) {
      event.preventDefault()
      const node = $getNodeByKey(selectedImageKey)
      if ($isImageNode(node)) {
        node.remove()
        selectedImageKey = null
        highlightSelectedImage(null)
        return true
      }
    }
    return false
  }

  const unregister = mergeRegister(
    registerRichText(editor),
    registerHistory(editor, createEmptyHistoryState(), 300),
    registerMarkdownShortcuts(editor, MARKDOWN_TRANSFORMERS),
    editor.registerCommand(
      TOGGLE_LINK_COMMAND,
      (payload) => {
        if (payload === null) {
          $toggleLink(null)
          return true
        }
        const url = typeof payload === "string" ? payload : payload.url
        if (!url || !isSafeUrl(url)) {
          return false
        }
        $toggleLink(url)
        return true
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand<InsertImagePayload>(
      INSERT_IMAGE_COMMAND,
      (payload) => {
        const imageNode = $createImageNode(payload)
        $insertNodeToNearestRoot(imageNode)
        return true
      },
      COMMAND_PRIORITY_EDITOR,
    ),
    editor.registerCommand(
      OPEN_LINK_DIALOG_COMMAND,
      () => {
        editor.getEditorState().read(() => {
          const sel = $getSelection()
          let existingUrl = ""
          if ($isRangeSelection(sel)) {
            const node = sel.anchor.getNode()
            const linkNode = $isLinkNode(node)
              ? node
              : $findMatchingParent(node, $isLinkNode)
            if (linkNode && $isLinkNode(linkNode)) {
              existingUrl = linkNode.getURL()
            }
          }
          callbacks.onOpenLinkDialog(existingUrl)
        })
        return true
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      CLICK_COMMAND,
      (event: MouseEvent) => {
        const target = event.target as HTMLElement | null
        const key = target?.getAttribute("data-lexical-image-key")
        if (key) {
          const nodeSel = $createNodeSelection()
          nodeSel.add(key)
          $setSelection(nodeSel)
          selectedImageKey = key
          highlightSelectedImage(key)
          return true
        }
        if (selectedImageKey) {
          selectedImageKey = null
          highlightSelectedImage(null)
        }
        return false
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_DELETE_COMMAND,
      handleImageDelete,
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_BACKSPACE_COMMAND,
      handleImageDelete,
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        const next = readSelectionSnapshot(callbacks.getSelectionState())
        if (next) callbacks.onSelectionStateChange(next)
        updateFloatingPosition()
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerCommand(
      CAN_UNDO_COMMAND,
      (payload) => {
        callbacks.onSelectionStateChange({
          ...callbacks.getSelectionState(),
          canUndo: payload,
        })
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerCommand(
      CAN_REDO_COMMAND,
      (payload) => {
        callbacks.onSelectionStateChange({
          ...callbacks.getSelectionState(),
          canRedo: payload,
        })
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerUpdateListener(({ editorState }) => {
      const empty = !editorState.read($hasContent)
      callbacks.onEmptyChange(empty)
      editorState.read(() => {
        const next = readSelectionSnapshot(callbacks.getSelectionState())
        if (next) callbacks.onSelectionStateChange(next)
      })
      updateFloatingPosition()
      callbacks.onContentChange(JSON.stringify(editorState.toJSON()), empty)
    }),
  )

  const onViewportChange = () => updateFloatingPosition()
  window.addEventListener("resize", onViewportChange)
  window.addEventListener("scroll", onViewportChange, true)

  return {
    editor,
    destroy: () => {
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange, true)
      unregister()
      editor.setRootElement(null)
    },
  }
}
