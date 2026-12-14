import { MediaService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteManyMediaAction(request: Request, ids: string[]) {
  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      for (const id of ids) {
        await MediaService.deleteMedia({
          client,
          path: { id },
        })
      }
    })
    return { success: true, message: `Deleted ${ids.length} media file(s)` }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
