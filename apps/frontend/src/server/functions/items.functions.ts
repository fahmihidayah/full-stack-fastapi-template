import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { ItemsService } from "@/client"
import { getServerApiClient, withApiErrorHandling } from "@/server/api-client"

const readItemsInputSchema = z
  .object({
    skip: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(500).default(100),
  })
  .optional()

const createItemInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
})

const updateItemInputSchema = z.object({
  id: z.string().min(1),
  body: z.object({
    title: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
  }),
})

const deleteItemInputSchema = z.object({
  id: z.string().min(1),
})

export const getItemsFn = createServerFn({ method: "GET" })
  .validator(readItemsInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await ItemsService.readItems({
        client,
        query: {
          skip: data?.skip ?? 0,
          limit: data?.limit ?? 100,
        },
      })
      return response.data
    })
  })

export const createItemFn = createServerFn({ method: "POST" })
  .validator(createItemInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await ItemsService.createItem({
        client,
        body: data,
      })
      return response.data
    })
  })

export const updateItemFn = createServerFn({ method: "POST" })
  .validator(updateItemInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await ItemsService.updateItem({
        client,
        path: { id: data.id },
        body: data.body,
      })
      return response.data
    })
  })

export const deleteItemFn = createServerFn({ method: "POST" })
  .validator(deleteItemInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await ItemsService.deleteItem({
        client,
        path: { id: data.id },
      })
      return response.data
    })
  })
