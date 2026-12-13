import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowLeft, Pencil } from "lucide-react"
import { RichTextViewer } from "@/components/RichText/RichTextViewer"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DeletePost } from "@/features/posts/components/DeletePost"
import { DraftBadge, PostByline } from "@/features/posts/components/PostMeta"
import {
  PostNotFound,
  PostSkeleton,
} from "@/features/posts/components/PostStates"
import { postQueryOptions } from "@/features/posts/queries"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/admin/posts/$postId/")({
  loader: async ({ context, params }) => {
    await context.queryClient
      .ensureQueryData(postQueryOptions(params.postId))
      .catch(() => undefined)
  },
  component: PostDetailPage,
})

function PostDetailPage() {
  const { postId } = Route.useParams()
  const { user } = useAuth()
  const { data: post, isLoading, isError } = useQuery(postQueryOptions(postId))

  if (isLoading) {
    return <PostSkeleton />
  }

  if (isError || !post) {
    return <PostNotFound />
  }

  const canManage = !!user && (user.is_superuser || user.id === post.author_id)

  return (
    <article className="w-full space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/posts">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            {m.posts_back_to_posts()}
          </Link>
        </Button>

        {canManage && (
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/posts/$postId/edit" params={{ postId: post.id }}>
                <Pencil className="mr-1.5 h-4 w-4" />
                {m.common_edit()}
              </Link>
            </Button>
            <DeletePost id={post.id} title={post.title} />
          </div>
        )}
      </div>

      <header className="space-y-4 border-b pb-6">
        {(post.category || post.status === "draft") && (
          <div className="flex flex-wrap items-center gap-2">
            {post.category && (
              <Link to="/admin/posts" search={{ category: post.category.id }}>
                <Badge variant="secondary">{post.category.name}</Badge>
              </Link>
            )}
            {post.status === "draft" && <DraftBadge />}
          </div>
        )}

        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
          {post.title}
        </h1>

        <PostByline post={post} size="md" />
      </header>

      <RichTextViewer
        key={post.updated_at ?? post.id}
        content={post.content}
        namespace="post-viewer"
        testId="post-content"
      />
    </article>
  )
}
