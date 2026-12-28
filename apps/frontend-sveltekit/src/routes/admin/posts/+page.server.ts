import { CategoriesService, type PostStatus, PostsService } from "#lib/client"
import {
  getServerApiClient,
  requireLocalsUser,
  withApiAuthHandling,
} from "#lib/server/api-client"
import type { PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
  const user = requireLocalsUser(locals)
  const tab = url.searchParams.get("tab") === "drafts" ? "drafts" : "published"
  const status: PostStatus = tab === "drafts" ? "draft" : "published"
  const categoryId = url.searchParams.get("category") || undefined
  const q = url.searchParams.get("q") || undefined
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1)
  const limit = 10
  const skip = (page - 1) * limit

  const [postsResult, categoriesResult] = await withApiAuthHandling(
    cookies,
    async () => {
      const client = getServerApiClient(cookies, { authenticated: true })
      const [postsRes, catsRes] = await Promise.all([
        PostsService.readPosts({
          client,
          query: {
            status,
            author_id: tab === "drafts" ? user.id : undefined,
            category_id: categoryId,
            q,
            skip,
            limit,
          },
        }),
        CategoriesService.readCategories({
          client,
          query: { skip: 0, limit: 100 },
        }),
      ])
      return [postsRes.data, catsRes.data] as const
    },
  )

  return {
    tab,
    q: q ?? "",
    categoryId: categoryId ?? "",
    page,
    limit,
    posts: postsResult.data,
    total: postsResult.count,
    categories: categoriesResult.data,
  }
}
