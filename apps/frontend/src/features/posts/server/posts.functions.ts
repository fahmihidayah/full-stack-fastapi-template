import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import {
  CategoriesService,
  MediaService,
  type PostCreate,
  type PostStatus,
  PostsService,
  type PostUpdate,
} from "@/client"
import { getServerApiClient, withApiErrorHandling } from "@/server/api-client"

const postStatusSchema = z.enum(["draft", "published"])

const readPostsInputSchema = z
  .object({
    categoryId: z.string().optional(),
    status: postStatusSchema.optional(),
    authorId: z.string().optional(),
    q: z.string().optional(),
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

const postIdInputSchema = z.object({
  id: z.string().min(1),
})

const createPostInputSchema = z.object({
  title: z.string().min(1).max(255),
  content: z.string().min(1),
  status: postStatusSchema.optional(),
  category_id: z.string().nullable().optional(),
})

const updatePostInputSchema = z.object({
  id: z.string().min(1),
  body: z.object({
    title: z.string().min(1).max(255).nullable().optional(),
    content: z.string().min(1).nullable().optional(),
    status: postStatusSchema.nullable().optional(),
    category_id: z.string().nullable().optional(),
  }),
})

const readCategoriesInputSchema = z
  .object({
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

export const getPostsFn = createServerFn({ method: "GET" })
  .validator(readPostsInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await PostsService.readPosts({
        client,
        query: {
          category_id: data?.categoryId ?? undefined,
          status: data?.status as PostStatus | undefined,
          author_id: data?.authorId ?? undefined,
          q: data?.q ?? undefined,
          skip: data?.skip ?? 0,
          limit: data?.limit ?? 10,
        },
      })
      return response.data
    })
  })

export const getPostFn = createServerFn({ method: "GET" })
  .validator(postIdInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await PostsService.readPost({
        client,
        path: { id: data.id },
      })
      return response.data
    })
  })

export const createPostFn = createServerFn({ method: "POST" })
  .validator(createPostInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const body: PostCreate = {
        title: data.title,
        content: data.content,
        status: data.status,
        category_id: data.category_id ?? null,
      }
      const response = await PostsService.createPost({
        client,
        body,
      })
      return response.data
    })
  })

export const updatePostFn = createServerFn({ method: "POST" })
  .validator(updatePostInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const body: PostUpdate = data.body
      const response = await PostsService.updatePost({
        client,
        path: { id: data.id },
        body,
      })
      return response.data
    })
  })

export const deletePostFn = createServerFn({ method: "POST" })
  .validator(postIdInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await PostsService.deletePost({
        client,
        path: { id: data.id },
      })
      return response.data
    })
  })

export const getCategoriesFn = createServerFn({ method: "GET" })
  .validator(readCategoriesInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await CategoriesService.readCategories({
        client,
        query: {
          skip: data?.skip ?? 0,
          limit: data?.limit ?? 100,
        },
      })
      return response.data
    })
  })

export const uploadMediaFn = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) {
      throw new Error("Expected FormData")
    }
    return data
  })
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const file = data.get("file")
      if (!(file instanceof File)) {
        throw new Error("File is required")
      }
      const altTextRaw = data.get("alt_text")
      const altText =
        typeof altTextRaw === "string" && altTextRaw.length > 0
          ? altTextRaw
          : undefined
      const client = getServerApiClient({ authenticated: true })
      const response = await MediaService.uploadMedia({
        client,
        body: {
          file,
          alt_text: altText,
        },
      })
      return response.data
    })
  })
