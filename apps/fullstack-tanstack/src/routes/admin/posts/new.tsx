import { createFileRoute } from "@tanstack/react-router"
import { PostComposer } from "@/features/posts/components/PostComposer"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/admin/posts/new")({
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
