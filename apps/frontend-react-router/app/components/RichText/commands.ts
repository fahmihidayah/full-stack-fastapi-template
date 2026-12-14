import { createCommand, type LexicalCommand } from 'lexical'

export type ImageAlignment = 'left' | 'center' | 'right'

export interface InsertImagePayload {
  src: string
  altText: string
  width?: number | null
  height?: number | null
  alignment?: ImageAlignment
}

export const INSERT_IMAGE_COMMAND: LexicalCommand<InsertImagePayload> =
  createCommand('INSERT_IMAGE_COMMAND')

export const OPEN_LINK_DIALOG_COMMAND: LexicalCommand<void> = createCommand(
  'OPEN_LINK_DIALOG_COMMAND',
)

export const BLOCK_TYPES = ['paragraph', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code'] as const

export type BlockType = (typeof BLOCK_TYPES)[number]
