import { type PostPublic, PostsService, type PostStatus } from '~/client'
import { getServerApiClient, withApiAuthHandling } from '~/lib/api-client.server'

export async function getPostsLoader(request: Request, options?: { publicOnly?: boolean }) {
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 10))
  const search = url.searchParams.get('search')?.trim() || undefined
  const status = (url.searchParams.get('status') as PostStatus | null) || undefined
  const skip = (page - 1) * limit

  try {
    const data = await withApiAuthHandling(
      async () => {
        const client = await getServerApiClient(request, { authenticated: true })
        const response = await PostsService.readPosts({
          client,
          query: {
            skip,
            limit,
            q: search,
            status: options?.publicOnly ? 'published' : status,
          },
        })
        return response.data
      },
      { redirectOnUnauthorized: !options?.publicOnly },
    )

    return {
      docs: data.data as PostPublic[],
      totalDocs: data.count,
      limit,
      page,
      totalPages: Math.max(1, Math.ceil(data.count / limit)),
    }
  } catch (err) {
    if (err instanceof Response) throw err
    if (options?.publicOnly) {
      return {
        docs: [] as PostPublic[],
        totalDocs: 0,
        limit,
        page,
        totalPages: 1,
      }
    }
    throw err
  }
}
