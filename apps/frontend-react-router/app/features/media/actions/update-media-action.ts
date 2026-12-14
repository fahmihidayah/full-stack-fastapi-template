import { type ActionFunctionArgs, redirect } from 'react-router'
import { MediaService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function updateMediaAction({ request, params }: ActionFunctionArgs) {
  const id = params.id
  if (!id) {
    return { success: false as const, errors: { form: ['Media ID is required'] } }
  }

  const formData = await request.formData()
  const alt = formData.get('alt')?.toString().trim() ?? ''

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await MediaService.updateMedia({
        client,
        path: { id },
        body: {
          alt_text: alt || null,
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
