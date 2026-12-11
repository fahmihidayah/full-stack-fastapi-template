import { createServerFn } from "@tanstack/react-start"
import { ItemsService } from "@/client"
import {
  createItemInputSchema,
  deleteItemInputSchema,
  readItemsInputSchema,
  updateItemInputSchema,
} from "@/features/items/schemas"
import { getServerApiClient, withApiErrorHandling } from "@/server/api-client"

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
