import { $createCodeNode, $isCodeNode } from "@lexical/code"
import { $isLinkNode } from "@lexical/link"
import {
  $createHeadingNode,
  $isHeadingNode,
  type HeadingTagType,
} from "@lexical/rich-text"
import { $setBlocksType } from "@lexical/selection"
import { $findMatchingParent } from "@lexical/utils"
import {
  $createParagraphNode,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  type ElementFormatType,
  type LexicalEditor,
} from "lexical"
import type { BlockType } from "./commands"

export interface SelectionState {
  blockType: BlockType
  align: ElementFormatType
  isBold: boolean
  isItalic: boolean
  isUnderline: boolean
  isCode: boolean
  isLink: boolean
  canUndo: boolean
  canRedo: boolean
}

export const INITIAL_SELECTION_STATE: SelectionState = {
  blockType: "paragraph",
  align: "left",
  isBold: false,
  isItalic: false,
  isUnderline: false,
  isCode: false,
  isLink: false,
  canUndo: false,
  canRedo: false,
}

export function setBlockType(editor: LexicalEditor, type: BlockType): void {
  editor.update(() => {
    const selection = $getSelection()
    if (!$isRangeSelection(selection)) {
      return
    }
    if (type === "paragraph") {
      $setBlocksType(selection, () => $createParagraphNode())
    } else if (type === "code") {
      $setBlocksType(selection, () => $createCodeNode())
    } else {
      $setBlocksType(selection, () =>
        $createHeadingNode(type as HeadingTagType),
      )
    }
  })
}

export function readSelectionSnapshot(
  prev: SelectionState,
): SelectionState | null {
  const selection = $getSelection()
  if (!$isRangeSelection(selection)) {
    return null
  }

  const anchorNode = selection.anchor.getNode()
  const topElement =
    anchorNode.getKey() === "root"
      ? anchorNode
      : ($findMatchingParent(anchorNode, (n) => {
          const parent = n.getParent()
          return parent !== null && $isRootOrShadowRoot(parent)
        }) ?? anchorNode.getTopLevelElementOrThrow())

  let blockType: BlockType = "paragraph"
  if ($isHeadingNode(topElement)) {
    blockType = topElement.getTag() as BlockType
  } else if ($isCodeNode(topElement)) {
    blockType = "code"
  }

  const align: ElementFormatType = $isElementNode(topElement)
    ? topElement.getFormatType() || "left"
    : "left"

  const parent = anchorNode.getParent()
  const isLink =
    $isLinkNode(anchorNode) ||
    (parent !== null && $isLinkNode(parent)) ||
    $findMatchingParent(anchorNode, $isLinkNode) !== null

  return {
    ...prev,
    blockType,
    align,
    isBold: selection.hasFormat("bold"),
    isItalic: selection.hasFormat("italic"),
    isUnderline: selection.hasFormat("underline"),
    isCode: selection.hasFormat("code"),
    isLink,
  }
}
