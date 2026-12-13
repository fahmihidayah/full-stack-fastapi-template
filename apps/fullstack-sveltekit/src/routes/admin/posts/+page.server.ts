import type { PostStatus } from "#lib/features/posts/types"
import { requireLocalsUser } from "#lib/server/auth-session"
import { listCategories, listPosts } from "#lib/server/posts/repository"
import type { PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireLocalsUser(locals)
  const tab = url.searchParams.get("tab") === "drafts" ? "drafts" : "published"
  const status: PostStatus = tab === "drafts" ? "draft" : "published"
  const categoryId = url.searchParams.get("category") || undefined
  const q = url.searchParams.get("q") || undefined
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1)
  const limit = 10
  const skip = (page - 1) * limit

  const [postsResult, categoriesResult] = await Promise.all([
    listPosts(user, {
      status,
      authorId: tab === "drafts" ? user.id : undefined,
      categoryId,
      q,
      skip,
      limit,
    }),
    listCategories(),
  ])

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
