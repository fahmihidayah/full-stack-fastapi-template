import { ArrowLeftIcon } from 'lucide-react'
import { useLoaderData, useNavigate } from 'react-router'
import { RichTextViewer } from '~/components/RichText/RichTextViewer'
import { getPostBySlugLoader } from '~/features/posts/loaders/get-post-by-slug-loader'
import { formatDate } from '~/lib/utils'
import type { Route } from './+types/_public.posts.$slug'

export async function loader({ request, params }: Route.LoaderArgs) {
  const post = await getPostBySlugLoader(request, params.slug)
  if (!post) {
    throw new Response('Post not found', { status: 404 })
  }
  return post
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: `${loaderData?.title || 'Post'}` },
    { name: 'description', content: loaderData?.excerpt || '' },
  ]
}

export default function PostDetailPage() {
  const post = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const createdAt = post.created_at ? new Date(post.created_at) : null
  const updatedAt = post.updated_at ? new Date(post.updated_at) : null

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => navigate('/posts')}
        className="mb-8 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        Back to posts
      </button>

      <article className="flex w-full flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl lg:text-5xl">{post.title}</h1>

        {createdAt ? (
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <time dateTime={createdAt.toISOString()}>{formatDate(createdAt)}</time>
            {updatedAt && updatedAt.getTime() !== createdAt.getTime() ? (
              <>
                <span>•</span>
                <span>Updated {formatDate(updatedAt)}</span>
              </>
            ) : null}
          </div>
        ) : null}
        <hr />
        <RichTextViewer content={post.content} />
      </article>
    </div>
  )
}
