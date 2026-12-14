import { type MediaPublic, MediaService } from '~/client'
import {
  getServerApiClient,
  resolveMediaUrl,
  withApiAuthHandling,
} from '~/lib/api-client.server'

function normalizeMedia(item: MediaPublic): MediaPublic {
  return {
    ...item,
    url: resolveMediaUrl(item.url),
  }
}

export async function getMediaLoader(request: Request) {
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 10))
  const skip = (page - 1) * limit

  const data = await withApiAuthHandling(async () => {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await MediaService.readMediaList({
      client,
      query: { skip, limit },
    })
    return response.data
  })

  return {
    docs: data.data.map(normalizeMedia),
    totalDocs: data.count,
    limit,
    page,
    totalPages: Math.max(1, Math.ceil(data.count / limit)),
  }
}
