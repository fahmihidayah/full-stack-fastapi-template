import { createFileRoute } from "@tanstack/react-router"
import { PostComposer } from "@/components/Posts/PostComposer"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/_layout/posts/new")({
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
