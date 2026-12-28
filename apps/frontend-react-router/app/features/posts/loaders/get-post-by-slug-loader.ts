import { type PostPublic, PostsService } from '~/client'
import { getApiErrorStatus, getServerApiClient } from '~/lib/api-client.server'

export async function getPostBySlugLoader(
  request: Request,
  idOrSlug: string,
): Promise<PostPublic | null> {
  try {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await PostsService.readPost({
      client,
      path: { id: idOrSlug },
    })
    return response.data
  } catch (err) {
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 401 || status === 422) {
      return null
    }
    throw err
  }
}
