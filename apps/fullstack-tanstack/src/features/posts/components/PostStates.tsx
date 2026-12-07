import { Link } from "@tanstack/react-router"
import { ArrowLeft, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { m } from "@/paraglide/messages"

export function PostSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-4">
      <Skeleton className="h-10 w-3/4" />
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-44" />
        </div>
      </div>
      <div className="space-y-3 pt-4">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </div>
  )
}

export function PostNotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-4 rounded-full bg-muted p-4">
        <FileText className="h-8 w-8 text-muted-foreground" />
      </div>
      <h1 className="text-xl font-semibold">{m.posts_not_found_title()}</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        {m.posts_not_found_description()}
      </p>
      <Button asChild variant="outline" className="mt-6">
        <Link to="/admin/posts">
          <ArrowLeft className="mr-2 h-4 w-4" />
          {m.posts_back_to_posts()}
        </Link>
      </Button>
    </div>
  )
}
