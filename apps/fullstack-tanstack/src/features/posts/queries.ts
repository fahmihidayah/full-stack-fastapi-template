import { queryOptions } from "@tanstack/react-query"
import { getCategoriesFn } from "@/features/categories/server/categories.functions"
import { getPostFn, getPostsFn } from "@/features/posts/server/posts.functions"
import type { PostStatus } from "@/features/posts/types"

export const POSTS_PAGE_SIZE = 10

export interface PostListFilters {
  categoryId?: string
  status?: PostStatus
  authorId?: string
  q?: string
  page?: number
}

export const postKeys = {
  all: ["posts"] as const,
  list: (filters: PostListFilters) => ["posts", "list", filters] as const,
  detail: (id: string) => ["posts", "detail", id] as const,
}

export const categoryKeys = {
  all: ["categories"] as const,
}

export const postsQueryOptions = (filters: PostListFilters) => {
  const page = Math.max(1, filters.page ?? 1)
  return queryOptions({
    queryKey: postKeys.list({ ...filters, page }),
    queryFn: () =>
      getPostsFn({
        data: {
          categoryId: filters.categoryId,
          status: filters.status,
          authorId: filters.authorId,
          q: filters.q,
          skip: (page - 1) * POSTS_PAGE_SIZE,
          limit: POSTS_PAGE_SIZE,
        },
      }),
  })
}

export const postQueryOptions = (id: string) =>
  queryOptions({
    queryKey: postKeys.detail(id),
    queryFn: () => getPostFn({ data: { id } }),
    retry: false,
  })

export const categoriesQueryOptions = () =>
  queryOptions({
    queryKey: categoryKeys.all,
    queryFn: () => getCategoriesFn({ data: { limit: 100 } }),
  })
