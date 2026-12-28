import { type MediaPublic, MediaService } from '~/client'
import {
  getApiErrorStatus,
  getServerApiClient,
  resolveMediaUrl,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function getMediaByIdLoader(
  request: Request,
  id: string,
): Promise<MediaPublic | null> {
  try {
    const item = await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      const response = await MediaService.readMedia({
        client,
        path: { id },
      })
      return response.data
    })
    return {
      ...item,
      url: resolveMediaUrl(item.url),
    }
  } catch (err) {
    if (err instanceof Response) throw err
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 422) {
      return null
    }
    throw err
  }
}
