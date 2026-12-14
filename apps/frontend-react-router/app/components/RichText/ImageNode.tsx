import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection'
import { mergeRegister } from '@lexical/utils'
import {
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type DOMExportOutput,
  type EditorConfig,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical'
import type React from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { cn } from '~/lib/utils'
import type { ImageAlignment, InsertImagePayload } from './commands'
import { isSafeUrl, resolveMediaUrl } from './urls'

export type SerializedImageNode = Spread<
  {
    src: string
    altText: string
    width?: number | null
    height?: number | null
    alignment?: ImageAlignment
  },
  SerializedLexicalNode
>

const ALIGNMENT_CLASSES: Record<ImageAlignment, string> = {
  left: 'mr-auto',
  center: 'mx-auto',
  right: 'ml-auto',
}

function ImageComponent({
  src,
  altText,
  width,
  height,
  alignment,
  nodeKey,
}: {
  src: string
  altText: string
  width?: number | null
  height?: number | null
  alignment: ImageAlignment
  nodeKey: NodeKey
}) {
  const [editor] = useLexicalComposerContext()
  const [isSelected, setSelected, clearSelection] = useLexicalNodeSelection(nodeKey)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const isEditable = editor.isEditable()

  const onDelete = useCallback(
    (event: KeyboardEvent) => {
      if (isSelected && $isNodeSelection($getSelection())) {
        event.preventDefault()
        const node = $getNodeByKey(nodeKey)
        if ($isImageNode(node)) {
          node.remove()
          return true
        }
      }
      return false
    },
    [isSelected, nodeKey],
  )

  useEffect(() => {
    if (!isEditable) {
      return
    }
    return mergeRegister(
      editor.registerCommand(
        CLICK_COMMAND,
        (event: MouseEvent) => {
          if (event.target === imageRef.current) {
            if (!event.shiftKey) {
              clearSelection()
            }
            setSelected(!isSelected)
            return true
          }
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(KEY_DELETE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
      editor.registerCommand(KEY_BACKSPACE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
    )
  }, [clearSelection, editor, isEditable, isSelected, onDelete, setSelected])

  return (
    <img
      ref={imageRef}
      src={resolveMediaUrl(src)}
      alt={altText}
      width={width ?? undefined}
      height={height ?? undefined}
      draggable={false}
      className={cn(
        'w-auto h-auto max-w-full max-h-[480px] rounded-md block',
        ALIGNMENT_CLASSES[alignment],
        isEditable && 'cursor-pointer',
        isEditable && isSelected && 'ring-2 ring-primary ring-offset-2',
      )}
    />
  )
}

function convertImageElement(domNode: HTMLElement): DOMConversionOutput | null {
  if (!(domNode instanceof HTMLImageElement)) {
    return null
  }
  const src = domNode.getAttribute('src') ?? ''
  if (!src || src.startsWith('data:') || !isSafeUrl(src)) {
    return null
  }
  const altText = domNode.getAttribute('alt') ?? ''
  const widthAttr = domNode.getAttribute('width')
  const heightAttr = domNode.getAttribute('height')
  const width = widthAttr ? Number.parseInt(widthAttr, 10) || null : null
  const height = heightAttr ? Number.parseInt(heightAttr, 10) || null : null
  return {
    node: $createImageNode({ src, altText, width, height }),
  }
}

export class ImageNode extends DecoratorNode<React.JSX.Element> {
  __src: string
  __altText: string
  __width: number | null
  __height: number | null
  __alignment: ImageAlignment

  static getType(): string {
    return 'image'
  }

  static clone(node: ImageNode): ImageNode {
    return new ImageNode(
      node.__src,
      node.__altText,
      node.__width,
      node.__height,
      node.__alignment,
      node.__key,
    )
  }

  static importJSON(serializedNode: SerializedImageNode): ImageNode {
    return $createImageNode({
      src: serializedNode.src,
      altText: serializedNode.altText,
      width: serializedNode.width ?? null,
      height: serializedNode.height ?? null,
      alignment: serializedNode.alignment ?? 'left',
    })
  }

  static importDOM(): DOMConversionMap | null {
    return {
      img: () => ({
        conversion: convertImageElement,
        priority: 0,
      }),
    }
  }

  constructor(
    src: string,
    altText: string,
    width?: number | null,
    height?: number | null,
    alignment: ImageAlignment = 'left',
    key?: NodeKey,
  ) {
    super(key)
    this.__src = src
    this.__altText = altText
    this.__width = width ?? null
    this.__height = height ?? null
    this.__alignment = alignment
  }

  getAlignment(): ImageAlignment {
    return this.getLatest().__alignment
  }

  setAlignment(alignment: ImageAlignment): void {
    const writable = this.getWritable()
    writable.__alignment = alignment
  }

  exportJSON(): SerializedImageNode {
    return {
      type: 'image',
      version: 1,
      src: this.__src,
      altText: this.__altText,
      width: this.__width,
      height: this.__height,
      alignment: this.__alignment,
    }
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('img')
    element.setAttribute('src', this.__src)
    element.setAttribute('alt', this.__altText)
    element.setAttribute('data-alignment', this.__alignment)
    if (this.__width) {
      element.setAttribute('width', String(this.__width))
    }
    if (this.__height) {
      element.setAttribute('height', String(this.__height))
    }
    return { element }
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const div = document.createElement('div')
    div.className = 'pc-image'
    return div
  }

  updateDOM(): false {
    return false
  }

  isInline(): false {
    return false
  }

  decorate(): React.JSX.Element {
    return (
      <ImageComponent
        src={this.__src}
        altText={this.__altText}
        width={this.__width}
        height={this.__height}
        alignment={this.__alignment}
        nodeKey={this.getKey()}
      />
    )
  }
}

export function $createImageNode(payload: InsertImagePayload): ImageNode {
  return new ImageNode(
    payload.src,
    payload.altText,
    payload.width,
    payload.height,
    payload.alignment ?? 'left',
  )
}

export function $isImageNode(node: LexicalNode | null | undefined): node is ImageNode {
  return node instanceof ImageNode
}
