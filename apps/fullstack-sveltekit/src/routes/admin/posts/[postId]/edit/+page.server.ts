import { error, fail, redirect } from "@sveltejs/kit"
import type { PostStatus } from "#lib/features/posts/types"
import { requireLocalsUser } from "#lib/server/auth-session"
import {
  getPostById,
  listCategories,
  updatePostRecord,
} from "#lib/server/posts/repository"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ params, locals }) => {
  const user = requireLocalsUser(locals)
  const [post, categoriesResult] = await Promise.all([
    getPostById(params.postId, user),
    listCategories(),
  ])
  if (!post) {
    error(404, "Post not found")
  }
  if (!user.is_superuser && post.author_id !== user.id) {
    error(403, "Not enough permissions")
  }
  return {
    post,
    categories: categoriesResult.data,
  }
}

export const actions: Actions = {
  default: async ({ params, request, locals }) => {
    const user = requireLocalsUser(locals)
    const formData = await request.formData()
    const title = formData.get("title")?.toString().trim() ?? ""
    const content = formData.get("content")?.toString() ?? ""
    const statusRaw = formData.get("status")?.toString()
    const status: PostStatus = statusRaw === "published" ? "published" : "draft"
    const categoryId = formData.get("category_id")?.toString() || null

    if (!title) {
      return fail(400, { error: "Title is required" })
    }

    try {
      await updatePostRecord(params.postId, user, {
        title,
        content,
        status,
        category_id: categoryId,
      })
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : "Failed to update post",
      })
    }

    redirect(303, `/admin/posts/${params.postId}`)
  },
}
