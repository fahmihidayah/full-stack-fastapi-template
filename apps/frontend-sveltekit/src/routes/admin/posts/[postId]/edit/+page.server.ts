import { error, fail, redirect } from "@sveltejs/kit"
import { CategoriesService, type PostStatus, PostsService } from "#lib/client"
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  requireLocalsUser,
  withApiAuthHandling,
} from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ params, locals, cookies }) => {
  const user = requireLocalsUser(locals)
  try {
    const [post, categories] = await withApiAuthHandling(cookies, async () => {
      const client = getServerApiClient(cookies, { authenticated: true })
      const [postRes, catsRes] = await Promise.all([
        PostsService.readPost({
          client,
          path: { id: params.postId },
        }),
        CategoriesService.readCategories({
          client,
          query: { skip: 0, limit: 100 },
        }),
      ])
      return [postRes.data, catsRes.data.data] as const
    })

    if (!user.is_superuser && post.author_id !== user.id) {
      error(403, "Not enough permissions")
    }
    return { post, categories }
  } catch (err) {
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 422) {
      error(404, "Post not found")
    }
    throw err
  }
}

export const actions: Actions = {
  default: async ({ params, request, locals, cookies }) => {
    requireLocalsUser(locals)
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
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await PostsService.updatePost({
          client,
          path: { id: params.postId },
          body: {
            title,
            content,
            status,
            category_id: categoryId,
          },
        })
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to update post",
      })
    }

    redirect(303, `/admin/posts/${params.postId}`)
  },
}
