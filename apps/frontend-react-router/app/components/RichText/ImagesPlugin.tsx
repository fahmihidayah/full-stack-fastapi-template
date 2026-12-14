import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $insertNodeToNearestRoot, mergeRegister } from '@lexical/utils'
import {
  $getSelection,
  $isNodeSelection,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_LOW,
  type ElementFormatType,
  FORMAT_ELEMENT_COMMAND,
} from 'lexical'
import { useEffect } from 'react'
import { type ImageAlignment, INSERT_IMAGE_COMMAND, type InsertImagePayload } from './commands'
import { $createImageNode, $isImageNode } from './ImageNode'

function toImageAlignment(format: ElementFormatType): ImageAlignment | null {
  if (format === 'center') return 'center'
  if (format === 'right' || format === 'end') return 'right'
  if (format === 'left' || format === 'start' || format === '') return 'left'
  return null
}

export function ImagesPlugin(): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    return mergeRegister(
      editor.registerCommand<InsertImagePayload>(
        INSERT_IMAGE_COMMAND,
        (payload) => {
          const imageNode = $createImageNode(payload)
          $insertNodeToNearestRoot(imageNode)
          return true
        },
        COMMAND_PRIORITY_EDITOR,
      ),
      editor.registerCommand<ElementFormatType>(
        FORMAT_ELEMENT_COMMAND,
        (format) => {
          const alignment = toImageAlignment(format)
          if (!alignment) {
            return false
          }
          const selection = $getSelection()
          if (!$isNodeSelection(selection)) {
            return false
          }
          const imageNodes = selection.getNodes().filter($isImageNode)
          if (imageNodes.length === 0) {
            return false
          }
          for (const node of imageNodes) {
            node.setAlignment(alignment)
          }
          return true
        },
        COMMAND_PRIORITY_LOW,
      ),
    )
  }, [editor])

  return null
}
