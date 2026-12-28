import {
  DecoratorNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical"
import type { InsertImagePayload } from "./commands"
import { isSafeUrl, resolveMediaUrl } from "./urls"

export type SerializedImageNode = Spread<
  {
    src: string
    altText: string
    width?: number | null
    height?: number | null
  },
  SerializedLexicalNode
>

function convertImageElement(domNode: HTMLElement): DOMConversionOutput | null {
  if (!(domNode instanceof HTMLImageElement)) {
    return null
  }
  const src = domNode.getAttribute("src") ?? ""
  if (!src || src.startsWith("data:") || !isSafeUrl(src)) {
    return null
  }
  const altText = domNode.getAttribute("alt") ?? ""
  const widthAttr = domNode.getAttribute("width")
  const heightAttr = domNode.getAttribute("height")
  const width = widthAttr ? Number.parseInt(widthAttr, 10) || null : null
  const height = heightAttr ? Number.parseInt(heightAttr, 10) || null : null
  return {
    node: $createImageNode({ src, altText, width, height }),
  }
}

export class ImageNode extends DecoratorNode<null> {
  __src: string
  __altText: string
  __width: number | null
  __height: number | null

  static getType(): string {
    return "image"
  }

  static clone(node: ImageNode): ImageNode {
    return new ImageNode(
      node.__src,
      node.__altText,
      node.__width,
      node.__height,
      node.__key,
    )
  }

  static importJSON(serializedNode: SerializedImageNode): ImageNode {
    return $createImageNode({
      src: serializedNode.src,
      altText: serializedNode.altText,
      width: serializedNode.width ?? null,
      height: serializedNode.height ?? null,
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
    key?: NodeKey,
  ) {
    super(key)
    this.__src = src
    this.__altText = altText
    this.__width = width ?? null
    this.__height = height ?? null
  }

  exportJSON(): SerializedImageNode {
    return {
      type: "image",
      version: 1,
      src: this.__src,
      altText: this.__altText,
      width: this.__width,
      height: this.__height,
    }
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement("img")
    element.setAttribute("src", this.__src)
    element.setAttribute("alt", this.__altText)
    if (this.__width) {
      element.setAttribute("width", String(this.__width))
    }
    if (this.__height) {
      element.setAttribute("height", String(this.__height))
    }
    return { element }
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const div = document.createElement("div")
    div.className = "pc-image"
    div.dataset.lexicalImageKey = this.getKey()

    const img = document.createElement("img")
    img.src = resolveMediaUrl(this.__src)
    img.alt = this.__altText
    if (this.__width) img.width = this.__width
    if (this.__height) img.height = this.__height
    img.draggable = false
    img.dataset.lexicalImageKey = this.getKey()
    img.className = "max-w-full h-auto rounded-md mx-auto block"
    div.appendChild(img)

    return div
  }

  updateDOM(): false {
    return false
  }

  isInline(): false {
    return false
  }

  decorate(): null {
    return null
  }
}

export function $createImageNode(payload: InsertImagePayload): ImageNode {
  return new ImageNode(
    payload.src,
    payload.altText,
    payload.width,
    payload.height,
  )
}

export function $isImageNode(
  node: LexicalNode | null | undefined,
): node is ImageNode {
  return node instanceof ImageNode
}
