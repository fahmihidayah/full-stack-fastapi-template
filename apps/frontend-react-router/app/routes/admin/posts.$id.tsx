import { useLoaderData } from 'react-router'
import { updatePostAction } from '~/features/posts/actions/update-post-action'
import { PostComposer } from '~/features/posts/components/PostComposer'
import { getPostByIdLoader } from '~/features/posts/loaders/get-post-by-id-loader'
import { getPostCategoriesLoader } from '~/features/posts/loaders/get-post-categories-loader'
import { userContext } from '~/features/users/contexts'
import * as m from '~/paraglide/messages.js'
import type { Route } from './+types/posts.$id'

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  const [post, categories] = await Promise.all([
    getPostByIdLoader(request, params.id),
    getPostCategoriesLoader(request),
  ])
  if (!post) throw new Response('Post not found', { status: 404 })
  return {
    post,
    categories,
    isSuperuser: Boolean(authSession.user?.is_superuser),
  }
}

export function action({ request, params }: Route.ActionArgs) {
  return updatePostAction(request, params.id)
}

export function meta() {
  return [{ title: m.posts_edit_page_title() }]
}

export default function EditPostPage() {
  const { post, categories, isSuperuser } = useLoaderData<typeof loader>()
  return (
    <div className="w-full p-6">
      <PostComposer key={post.id} post={post} categories={categories} isSuperuser={isSuperuser} />
    </div>
  )
}
