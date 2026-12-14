import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import { mergeRegister } from "@lexical/utils"
import {
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  FORMAT_TEXT_COMMAND,
  SELECTION_CHANGE_COMMAND,
} from "lexical"
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Underline,
} from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Button } from "~/components/ui/button"
import { cn } from "~/lib/utils"
import * as m from "~/paraglide/messages.js"
import { OPEN_LINK_DIALOG_COMMAND } from "./commands"
import { setBlockType, useSelectionState } from "./useSelectionState"

interface Position {
  top: number
  left: number
}

export function FloatingToolbarPlugin() {
  const [editor] = useLexicalComposerContext()
  const selection = useSelectionState(editor)
  const [position, setPosition] = useState<Position | null>(null)

  const updatePosition = useCallback(() => {
    if (typeof window === "undefined") {
      return
    }
    editor.getEditorState().read(() => {
      const sel = $getSelection()
      if (
        !$isRangeSelection(sel) ||
        sel.isCollapsed() ||
        sel.getTextContent().trim().length === 0 ||
        selection.blockType === "code"
      ) {
        setPosition(null)
        return
      }

      const domSelection = window.getSelection()
      if (!domSelection || domSelection.rangeCount === 0) {
        setPosition(null)
        return
      }
      const rootElement = editor.getRootElement()
      if (
        !rootElement?.contains(domSelection.anchorNode) ||
        !rootElement.contains(domSelection.focusNode)
      ) {
        setPosition(null)
        return
      }

      const rect = domSelection.getRangeAt(0).getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) {
        setPosition(null)
        return
      }

      const toolbarHeight = 44
      const topAbove = rect.top - toolbarHeight - 8
      const top = topAbove < 16 ? rect.bottom + 8 : topAbove
      const left = Math.max(
        16,
        Math.min(window.innerWidth - 16, rect.left + rect.width / 2),
      )
      setPosition({ top, left })
    })
  }, [editor, selection.blockType])

  useEffect(() => {
    const unregister = mergeRegister(
      editor.registerUpdateListener(() => {
        updatePosition()
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          updatePosition()
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
    )

    const onViewportChange = () => updatePosition()
    window.addEventListener("resize", onViewportChange)
    window.addEventListener("scroll", onViewportChange, true)

    return () => {
      unregister()
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange, true)
    }
  }, [editor, updatePosition])

  if (!position || typeof document === "undefined") {
    return null
  }

  return createPortal(
    <div
      role="toolbar"
      aria-label={m.editor_selection_toolbar()}
      data-testid="floating-toolbar"
      style={{
        position: "fixed",
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: "translateX(-50%)",
      }}
      className="z-50 flex items-center gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
      onMouseDown={(e) => e.preventDefault()}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.isBold && "bg-accent")}
        aria-label={m.editor_bold()}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
      >
        <Bold className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.isItalic && "bg-accent")}
        aria-label={m.editor_italic()}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
      >
        <Italic className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.isUnderline && "bg-accent")}
        aria-label={m.editor_underline()}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
      >
        <Underline className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.isCode && "bg-accent")}
        aria-label={m.editor_inline_code()}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}
      >
        <Code className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.isLink && "bg-accent")}
        aria-label={m.editor_link()}
        onClick={() =>
          editor.dispatchCommand(OPEN_LINK_DIALOG_COMMAND, undefined)
        }
      >
        <Link2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.blockType === "h2" && "bg-accent")}
        aria-label={m.editor_block_heading({ level: "2" })}
        onClick={() =>
          setBlockType(
            editor,
            selection.blockType === "h2" ? "paragraph" : "h2",
          )
        }
      >
        <Heading2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-7 w-7", selection.blockType === "h3" && "bg-accent")}
        aria-label={m.editor_block_heading({ level: "3" })}
        onClick={() =>
          setBlockType(
            editor,
            selection.blockType === "h3" ? "paragraph" : "h3",
          )
        }
      >
        <Heading3 className="h-3.5 w-3.5" />
      </Button>
    </div>,
    document.body,
  )
}
