import { MediaService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteMediaAction(request: Request, id: string) {
  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await MediaService.deleteMedia({
        client,
        path: { id },
      })
    })
    return { success: true, message: 'Media deleted successfully' }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
