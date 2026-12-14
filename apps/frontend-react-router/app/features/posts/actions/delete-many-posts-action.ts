import { PostsService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteManyPostsAction(request: Request, ids: string[]) {
  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      for (const id of ids) {
        await PostsService.deletePost({
          client,
          path: { id },
        })
      }
    })
    return { success: true, message: `Deleted ${ids.length} post(s) successfully` }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
