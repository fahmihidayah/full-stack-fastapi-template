import { $isLinkNode, $toggleLink } from "@lexical/link"
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import { $findMatchingParent, mergeRegister } from "@lexical/utils"
import {
  $getSelection,
  $isRangeSelection,
  $setSelection,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_LOW,
  KEY_MODIFIER_COMMAND,
  type RangeSelection,
} from "lexical"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "~/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog"
import { Input } from "~/components/ui/input"
import { Label } from "~/components/ui/label"
import * as m from "~/paraglide/messages.js"
import { OPEN_LINK_DIALOG_COMMAND } from "./commands"
import { normalizeLinkUrl } from "./urls"

export function LinkDialogPlugin() {
  const [editor] = useLexicalComposerContext()
  const [open, setOpen] = useState(false)
  const [urlInput, setUrlInput] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isExistingLink, setIsExistingLink] = useState(false)
  const savedSelectionRef = useRef<RangeSelection | null>(null)

  const openDialog = useCallback(() => {
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) {
        return
      }
      savedSelectionRef.current = selection.clone()
      const anchorNode = selection.anchor.getNode()
      const linkNode = $isLinkNode(anchorNode)
        ? anchorNode
        : $findMatchingParent(anchorNode, $isLinkNode)
      if (linkNode) {
        setUrlInput(linkNode.getURL())
        setIsExistingLink(true)
      } else {
        setUrlInput("")
        setIsExistingLink(false)
      }
      setError(null)
      setOpen(true)
    })
  }, [editor])

  useEffect(() => {
    return mergeRegister(
      editor.registerCommand(
        OPEN_LINK_DIALOG_COMMAND,
        () => {
          openDialog()
          return true
        },
        COMMAND_PRIORITY_EDITOR,
      ),
      editor.registerCommand(
        KEY_MODIFIER_COMMAND,
        (event: KeyboardEvent) => {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === "k"
          ) {
            event.preventDefault()
            openDialog()
            return true
          }
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
    )
  }, [editor, openDialog])

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault()
    const normalized = normalizeLinkUrl(urlInput)
    if (!normalized) {
      setError(m.editor_link_invalid())
      return
    }
    editor.update(() => {
      if (savedSelectionRef.current) {
        $setSelection(savedSelectionRef.current)
      }
      $toggleLink(normalized, {
        target: "_blank",
        rel: "noopener noreferrer",
      })
    })
    setOpen(false)
    editor.focus()
  }

  const handleRemove = () => {
    editor.update(() => {
      if (savedSelectionRef.current) {
        $setSelection(savedSelectionRef.current)
      }
      $toggleLink(null)
    })
    setOpen(false)
    editor.focus()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleApply}>
          <DialogHeader>
            <DialogTitle>{m.editor_link_title()}</DialogTitle>
            <DialogDescription>{m.editor_link_description()}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-4">
            <Label htmlFor="editor-link-url">{m.editor_link_url()}</Label>
            <Input
              id="editor-link-url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value)
                if (error) {
                  setError(null)
                }
              }}
              placeholder="https://example.com"
              autoFocus
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {isExistingLink ? (
              <Button
                type="button"
                variant="destructive"
                onClick={handleRemove}
              >
                {m.editor_link_remove()}
              </Button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                {m.common_cancel()}
              </Button>
              <Button type="submit">{m.editor_link_apply()}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
