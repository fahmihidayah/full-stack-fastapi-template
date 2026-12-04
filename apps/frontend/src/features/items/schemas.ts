import { z } from "zod"

export const readItemsInputSchema = z
  .object({
    skip: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(500).default(100),
  })
  .optional()

export const createItemInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
})

export const updateItemInputSchema = z.object({
  id: z.string().min(1),
  body: z.object({
    title: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
  }),
})

export const deleteItemInputSchema = z.object({
  id: z.string().min(1),
})
