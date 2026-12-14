import type { ActionFunctionArgs } from 'react-router'
import { UsersService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteUserAction({ request, params }: ActionFunctionArgs) {
  const id = params.id
  if (!id) {
    return { success: false, message: 'User ID is required' }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await UsersService.deleteUser({
        client,
        path: { user_id: id },
      })
    })
    return { success: true, message: 'User deleted successfully' }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
