import { CodeNode } from "@lexical/code"
import { AutoLinkNode, LinkNode } from "@lexical/link"
import { HeadingNode, QuoteNode } from "@lexical/rich-text"
import { ImageNode } from "./image-node"

export const RICH_TEXT_NODES = [
  HeadingNode,
  QuoteNode,
  CodeNode,
  LinkNode,
  AutoLinkNode,
  ImageNode,
]

export const EMPTY_RICH_TEXT = JSON.stringify({
  root: {
    children: [
      {
        children: [],
        direction: null,
        format: "",
        indent: 0,
        type: "paragraph",
        version: 1,
      },
    ],
    direction: null,
    format: "",
    indent: 0,
    type: "root",
    version: 1,
  },
})
