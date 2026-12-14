import { MediaService } from '~/client'
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  resolveMediaUrl,
} from '~/lib/api-client.server'

export async function uploadMediaAction(request: Request) {
  const formData = await request.formData()
  const file = formData.get('file')
  const alt = formData.get('alt')?.toString().trim() || undefined

  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ errors: { file: ['File is required'] } }, { status: 400 })
  }

  try {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await MediaService.uploadMedia({
      client,
      body: {
        file,
        alt_text: alt,
      },
    })
    const uploaded = response.data
    return Response.json({
      id: uploaded.id,
      url: resolveMediaUrl(uploaded.url),
      alt: uploaded.alt_text ?? '',
      width: uploaded.width ?? undefined,
      height: uploaded.height ?? undefined,
    })
  } catch (err) {
    return Response.json(
      { errors: { file: [extractApiErrorDetail(err)] } },
      { status: getApiErrorStatus(err) ?? 400 },
    )
  }
}
