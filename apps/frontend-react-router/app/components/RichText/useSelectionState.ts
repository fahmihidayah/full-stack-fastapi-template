import { $createCodeNode, $isCodeNode } from '@lexical/code'
import { $isLinkNode } from '@lexical/link'
import { $createHeadingNode, $isHeadingNode, type HeadingTagType } from '@lexical/rich-text'
import { $setBlocksType } from '@lexical/selection'
import { $findMatchingParent, mergeRegister } from '@lexical/utils'
import {
  $createParagraphNode,
  $getSelection,
  $isElementNode,
  $isNodeSelection,
  $isRangeSelection,
  $isRootOrShadowRoot,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  type ElementFormatType,
  type LexicalEditor,
  SELECTION_CHANGE_COMMAND,
} from 'lexical'
import { useCallback, useEffect, useState } from 'react'
import type { BlockType } from './commands'
import { $isImageNode } from './ImageNode'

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

const INITIAL_STATE: SelectionState = {
  blockType: 'paragraph',
  align: 'left',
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
    if (type === 'paragraph') {
      $setBlocksType(selection, () => $createParagraphNode())
    } else if (type === 'code') {
      $setBlocksType(selection, () => $createCodeNode())
    } else {
      $setBlocksType(selection, () => $createHeadingNode(type as HeadingTagType))
    }
  })
}

export function useSelectionState(editor: LexicalEditor): SelectionState {
  const [state, setState] = useState<SelectionState>(INITIAL_STATE)

  const syncSelection = useCallback(() => {
    const selection = $getSelection()
    if ($isNodeSelection(selection)) {
      const imageNode = selection.getNodes().find($isImageNode)
      if (imageNode) {
        const align = imageNode.getAlignment()
        setState((prev) => ({
          ...prev,
          align,
          isBold: false,
          isItalic: false,
          isUnderline: false,
          isCode: false,
          isLink: false,
        }))
      }
      return
    }
    if (!$isRangeSelection(selection)) {
      return
    }

    const anchorNode = selection.anchor.getNode()
    const topElement =
      anchorNode.getKey() === 'root'
        ? anchorNode
        : ($findMatchingParent(anchorNode, (n) => {
            const parent = n.getParent()
            return parent !== null && $isRootOrShadowRoot(parent)
          }) ?? anchorNode.getTopLevelElementOrThrow())

    let blockType: BlockType = 'paragraph'
    if ($isHeadingNode(topElement)) {
      blockType = topElement.getTag() as BlockType
    } else if ($isCodeNode(topElement)) {
      blockType = 'code'
    }

    const align: ElementFormatType = $isElementNode(topElement)
      ? topElement.getFormatType() || 'left'
      : 'left'

    const parent = anchorNode.getParent()
    const isLink =
      $isLinkNode(anchorNode) ||
      (parent !== null && $isLinkNode(parent)) ||
      $findMatchingParent(anchorNode, $isLinkNode) !== null

    setState((prev) => ({
      ...prev,
      blockType,
      align,
      isBold: selection.hasFormat('bold'),
      isItalic: selection.hasFormat('italic'),
      isUnderline: selection.hasFormat('underline'),
      isCode: selection.hasFormat('code'),
      isLink,
    }))
  }, [])

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          syncSelection()
        })
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          syncSelection()
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        CAN_UNDO_COMMAND,
        (payload) => {
          setState((prev) => ({ ...prev, canUndo: payload }))
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        CAN_REDO_COMMAND,
        (payload) => {
          setState((prev) => ({ ...prev, canRedo: payload }))
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    )
  }, [editor, syncSelection])

  return state
}
