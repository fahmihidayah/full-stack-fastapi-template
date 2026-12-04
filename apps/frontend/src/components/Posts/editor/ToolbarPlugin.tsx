import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import {
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
} from "lexical"
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Image as ImageIcon,
  Italic,
  Link2,
  Loader2,
  Redo2,
  Underline,
  Undo2,
} from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { uploadMediaFn } from "@/features/posts/server/posts.functions"
import useCustomToast from "@/hooks/useCustomToast"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages"
import { handleError } from "@/utils"
import {
  type BlockType,
  INSERT_IMAGE_COMMAND,
  OPEN_LINK_DIALOG_COMMAND,
} from "./commands"
import { setBlockType, useSelectionState } from "./useSelectionState"

function ToolbarButton({
  active,
  disabled,
  label,
  onClick,
  children,
}: {
  active?: boolean
  disabled?: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("h-8 w-8", active && "bg-accent text-accent-foreground")}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

export function ToolbarPlugin() {
  const [editor] = useLexicalComposerContext()
  const selection = useSelectionState(editor)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const { showErrorToast } = useCustomToast()

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) {
      return
    }
    if (!file.type.startsWith("image/")) {
      showErrorToast(m.editor_image_invalid())
      return
    }

    const altText = file.name.replace(/\.[^.]+$/, "").slice(0, 255)
    const formData = new FormData()
    formData.append("file", file)
    if (altText) {
      formData.append("alt_text", altText)
    }

    setUploading(true)
    try {
      const data = await uploadMediaFn({ data: formData })
      if (data.url) {
        editor.dispatchCommand(INSERT_IMAGE_COMMAND, {
          src: data.url,
          altText: data.alt_text ?? altText,
          width: data.width ?? null,
          height: data.height ?? null,
        })
      }
    } catch (err) {
      handleError.call(
        showErrorToast,
        err instanceof Error ? err : new Error(String(err)),
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      role="toolbar"
      aria-label={m.editor_toolbar()}
      className="sticky top-16 z-10 flex flex-wrap items-center gap-1 rounded-lg border bg-background/95 p-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80 mb-4"
    >
      <ToolbarButton
        label={m.editor_undo()}
        disabled={!selection.canUndo}
        onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
      >
        <Undo2 className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_redo()}
        disabled={!selection.canRedo}
        onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
      >
        <Redo2 className="h-4 w-4" />
      </ToolbarButton>

      <Separator orientation="vertical" className="mx-1 h-5" />

      <Select
        value={selection.blockType}
        onValueChange={(value) => setBlockType(editor, value as BlockType)}
      >
        <SelectTrigger
          className="h-8 w-[140px] text-xs"
          aria-label={m.editor_block_type()}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            editor.focus()
          }}
        >
          <SelectItem value="paragraph">
            {m.editor_block_paragraph()}
          </SelectItem>
          <SelectItem value="h1">
            {m.editor_block_heading({ level: "1" })}
          </SelectItem>
          <SelectItem value="h2">
            {m.editor_block_heading({ level: "2" })}
          </SelectItem>
          <SelectItem value="h3">
            {m.editor_block_heading({ level: "3" })}
          </SelectItem>
          <SelectItem value="h4">
            {m.editor_block_heading({ level: "4" })}
          </SelectItem>
          <SelectItem value="h5">
            {m.editor_block_heading({ level: "5" })}
          </SelectItem>
          <SelectItem value="h6">
            {m.editor_block_heading({ level: "6" })}
          </SelectItem>
          <SelectItem value="code">{m.editor_block_code()}</SelectItem>
        </SelectContent>
      </Select>

      <Separator orientation="vertical" className="mx-1 h-5" />

      <ToolbarButton
        label={m.editor_bold()}
        active={selection.isBold}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
      >
        <Bold className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_italic()}
        active={selection.isItalic}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
      >
        <Italic className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_underline()}
        active={selection.isUnderline}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
      >
        <Underline className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_inline_code()}
        active={selection.isCode}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}
      >
        <Code className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_link()}
        active={selection.isLink}
        onClick={() =>
          editor.dispatchCommand(OPEN_LINK_DIALOG_COMMAND, undefined)
        }
      >
        <Link2 className="h-4 w-4" />
      </ToolbarButton>

      <Separator orientation="vertical" className="mx-1 h-5" />

      <ToolbarButton
        label={m.editor_align_left()}
        active={selection.align === "left"}
        onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "left")}
      >
        <AlignLeft className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_align_center()}
        active={selection.align === "center"}
        onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "center")}
      >
        <AlignCenter className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_align_right()}
        active={selection.align === "right"}
        onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "right")}
      >
        <AlignRight className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label={m.editor_align_justify()}
        active={selection.align === "justify"}
        onClick={() =>
          editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "justify")
        }
      >
        <AlignJustify className="h-4 w-4" />
      </ToolbarButton>

      <Separator orientation="vertical" className="mx-1 h-5" />

      <ToolbarButton
        label={m.editor_image()}
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ImageIcon className="h-4 w-4" />
        )}
      </ToolbarButton>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        data-testid="editor-image-input"
        className="hidden"
        onChange={handleImageSelect}
      />
    </div>
  )
}
