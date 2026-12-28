import { error, fail, redirect } from "@sveltejs/kit"
import { PostsService } from "#lib/client"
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
    const post = await withApiAuthHandling(cookies, async () => {
      const client = getServerApiClient(cookies, { authenticated: true })
      const res = await PostsService.readPost({
        client,
        path: { id: params.postId },
      })
      return res.data
    })
    const canEdit = user.is_superuser || post.author_id === user.id
    return { post, canEdit }
  } catch (err) {
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 422) {
      error(404, "Post not found")
    }
    throw err
  }
}

export const actions: Actions = {
  delete: async ({ params, locals, cookies }) => {
    requireLocalsUser(locals)
    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await PostsService.deletePost({
          client,
          path: { id: params.postId },
        })
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to delete post",
      })
    }
    redirect(303, "/admin/posts")
  },
}
