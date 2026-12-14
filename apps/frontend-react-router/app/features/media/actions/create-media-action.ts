import { type ActionFunctionArgs, redirect } from 'react-router'
import { MediaService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function createMediaAction({ request }: ActionFunctionArgs) {
  const formData = await request.formData()
  const file = formData.get('file')
  const alt = formData.get('alt')?.toString().trim() || undefined

  if (!(file instanceof File) || file.size === 0) {
    return {
      success: false as const,
      errors: { file: ['Please select a file to upload'] },
    }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await MediaService.uploadMedia({
        client,
        body: {
          file,
          alt_text: alt,
        },
      })
    })
    return redirect('/admin/media')
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false as const,
      errors: { form: [extractApiErrorDetail(err)] },
    }
  }
}
