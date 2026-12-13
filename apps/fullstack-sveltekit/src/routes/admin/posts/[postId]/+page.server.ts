import { error, fail, redirect } from "@sveltejs/kit"
import { requireLocalsUser } from "#lib/server/auth-session"
import { deletePostRecord, getPostById } from "#lib/server/posts/repository"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ params, locals }) => {
  const user = requireLocalsUser(locals)
  const post = await getPostById(params.postId, user)
  if (!post) {
    error(404, "Post not found")
  }
  const canEdit = user.is_superuser || post.author_id === user.id
  return { post, canEdit }
}

export const actions: Actions = {
  delete: async ({ params, locals }) => {
    const user = requireLocalsUser(locals)
    try {
      await deletePostRecord(params.postId, user)
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : "Failed to delete post",
      })
    }
    redirect(303, "/admin/posts")
  },
}
