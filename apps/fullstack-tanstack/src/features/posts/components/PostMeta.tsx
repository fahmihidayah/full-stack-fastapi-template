import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import type { PostSummary } from "@/features/posts/types"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages"
import { getLocale } from "@/paraglide/runtime"
import { getInitials } from "@/utils"

export function formatPostDate(
  post: Pick<PostSummary, "published_at" | "created_at">,
): string {
  const iso = post.published_at ?? post.created_at
  if (!iso) {
    return ""
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ""
  }
  return date.toLocaleDateString(getLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function DraftBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
        className,
      )}
    >
      {m.posts_status_draft()}
    </Badge>
  )
}

export function PostByline({
  post,
  size = "sm",
}: {
  post: Pick<
    PostSummary,
    "author" | "reading_time" | "published_at" | "created_at"
  >
  size?: "sm" | "md"
}) {
  const formattedDate = formatPostDate(post)
  const readingTime = m.posts_reading_time({
    minutes: String(post.reading_time),
  })
  const dateIso = post.published_at ?? post.created_at ?? undefined

  if (size === "md") {
    return (
      <div className="flex items-center gap-3">
        <Avatar className="h-10 w-10">
          <AvatarFallback className="text-xs font-medium">
            {getInitials(post.author.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">
            {post.author.name}
          </span>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>{readingTime}</span>
            {formattedDate && (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={dateIso}>{formattedDate}</time>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Avatar className="h-6 w-6">
        <AvatarFallback className="text-[10px] font-medium">
          {getInitials(post.author.name)}
        </AvatarFallback>
      </Avatar>
      <span className="font-medium text-foreground">{post.author.name}</span>
      <span aria-hidden="true">·</span>
      <span>{readingTime}</span>
      {formattedDate && (
        <>
          <span aria-hidden="true">·</span>
          <time dateTime={dateIso}>{formattedDate}</time>
        </>
      )}
    </div>
  )
}
