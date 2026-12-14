import { useLoaderData } from 'react-router'
import { createPostAction } from '~/features/posts/actions/create-post-action'
import { PostComposer } from '~/features/posts/components/PostComposer'
import { getPostCategoriesLoader } from '~/features/posts/loaders/get-post-categories-loader'
import { userContext } from '~/features/users/contexts'
import * as m from '~/paraglide/messages.js'
import type { Route } from './+types/posts.new'

export async function loader({ request, context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  const categories = await getPostCategoriesLoader(request)
  return {
    categories,
    isSuperuser: Boolean(authSession.user?.is_superuser),
  }
}

export function action({ request }: Route.ActionArgs) {
  return createPostAction(request)
}

export function meta() {
  return [{ title: m.posts_new_page_title() }]
}

export default function NewPostPage() {
  const { categories, isSuperuser } = useLoaderData<typeof loader>()
  return (
    <div className="w-full p-6">
      <PostComposer categories={categories} isSuperuser={isSuperuser} />
    </div>
  )
}
