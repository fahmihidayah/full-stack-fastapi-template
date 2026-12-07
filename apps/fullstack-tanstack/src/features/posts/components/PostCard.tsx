import { Link } from "@tanstack/react-router"
import { Badge } from "@/components/ui/badge"
import type { PostSummary } from "@/features/posts/types"
import { DraftBadge, PostByline } from "./PostMeta"

export function PostCard({ post }: { post: PostSummary }) {
  return (
    <article
      data-testid="post-card"
      className="flex flex-col gap-3 border-b py-6 first:pt-2 last:border-b-0"
    >
      <PostByline post={post} size="sm" />

      <Link
        to="/admin/posts/$postId"
        params={{ postId: post.id }}
        className="group block space-y-2"
      >
        <h2 className="text-xl font-bold tracking-tight text-foreground group-hover:underline">
          {post.title}
        </h2>
        {post.excerpt && (
          <p className="line-clamp-2 font-serif text-base leading-relaxed text-muted-foreground">
            {post.excerpt}
          </p>
        )}
      </Link>

      {(post.category || post.status === "draft") && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {post.category && (
            <Link
              to="/admin/posts"
              search={{ category: post.category.id }}
              className="inline-flex"
            >
              <Badge variant="secondary" className="hover:bg-secondary/80">
                {post.category.name}
              </Badge>
            </Link>
          )}
          {post.status === "draft" && <DraftBadge />}
        </div>
      )}
    </article>
  )
}
