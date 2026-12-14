import { type PostPublic, PostsService } from '~/client'
import {
  getApiErrorStatus,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function getPostByIdLoader(
  request: Request,
  id: string,
): Promise<PostPublic | null> {
  try {
    return await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      const response = await PostsService.readPost({
        client,
        path: { id },
      })
      return response.data
    })
  } catch (err) {
    if (err instanceof Response) throw err
    if (getApiErrorStatus(err) === 404) {
      return null
    }
    throw err
  }
}
