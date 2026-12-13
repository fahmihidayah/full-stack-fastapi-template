import { fail, redirect } from "@sveltejs/kit"
import type { PostStatus } from "#lib/features/posts/types"
import { requireLocalsUser } from "#lib/server/auth-session"
import { createPostRecord, listCategories } from "#lib/server/posts/repository"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals }) => {
  requireLocalsUser(locals)
  const categoriesResult = await listCategories()
  return {
    categories: categoriesResult.data,
  }
}

export const actions: Actions = {
  default: async ({ request, locals }) => {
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

    let postId: string
    try {
      const created = await createPostRecord(user, {
        title,
        content,
        status,
        category_id: categoryId,
      })
      postId = created.id
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : "Failed to save post",
      })
    }

    redirect(303, `/admin/posts/${postId}`)
  },
}
