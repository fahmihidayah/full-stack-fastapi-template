import { fail, redirect } from "@sveltejs/kit"
import { CategoriesService, type PostStatus, PostsService } from "#lib/client"
import {
  extractApiErrorDetail,
  getServerApiClient,
  requireLocalsUser,
  withApiAuthHandling,
} from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, cookies }) => {
  requireLocalsUser(locals)
  const categories = await withApiAuthHandling(cookies, async () => {
    const client = getServerApiClient(cookies, { authenticated: true })
    const res = await CategoriesService.readCategories({
      client,
      query: { skip: 0, limit: 100 },
    })
    return res.data.data
  })
  return { categories }
}

export const actions: Actions = {
  default: async ({ request, locals, cookies }) => {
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

    let createdId: string
    try {
      const created = await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        const res = await PostsService.createPost({
          client,
          body: {
            title,
            content,
            status,
            category_id: categoryId,
          },
        })
        return res.data
      })
      createdId = created.id
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to create post",
      })
    }

    redirect(
      303,
      status === "published"
        ? `/admin/posts/${createdId}`
        : `/admin/posts/${createdId}/edit`,
    )
  },
}
