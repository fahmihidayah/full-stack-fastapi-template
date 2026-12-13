import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Navigate } from "@tanstack/react-router"
import { PostComposer } from "@/features/posts/components/PostComposer"
import {
  PostNotFound,
  PostSkeleton,
} from "@/features/posts/components/PostStates"
import {
  categoriesQueryOptions,
  postQueryOptions,
} from "@/features/posts/queries"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/admin/posts/$postId/edit")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient
        .ensureQueryData(postQueryOptions(params.postId))
        .catch(() => undefined),
      context.queryClient.ensureQueryData(categoriesQueryOptions()),
    ])
  },
  component: EditPostPage,
  head: () => ({
    meta: [
      {
        title: m.posts_edit_page_title(),
      },
    ],
  }),
})

function EditPostPage() {
  const { postId } = Route.useParams()
  const { user } = useAuth()
  const { data: post, isLoading, isError } = useQuery(postQueryOptions(postId))

  if (isLoading || !user) {
    return <PostSkeleton />
  }

  if (isError || !post) {
    return <PostNotFound />
  }

  if (!user.is_superuser && user.id !== post.author_id) {
    return <Navigate to="/admin/posts/$postId" params={{ postId }} replace />
  }

  return <PostComposer key={post.id} post={post} />
}
