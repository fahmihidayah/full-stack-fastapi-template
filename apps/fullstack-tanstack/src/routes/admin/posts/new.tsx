import { createFileRoute } from "@tanstack/react-router"
import { PostComposer } from "@/features/posts/components/PostComposer"
import { categoriesQueryOptions } from "@/features/posts/queries"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/admin/posts/new")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(categoriesQueryOptions())
  },
  component: NewPostPage,
  head: () => ({
    meta: [
      {
        title: m.posts_new_page_title(),
      },
    ],
  }),
})

function NewPostPage() {
  return <PostComposer />
}
