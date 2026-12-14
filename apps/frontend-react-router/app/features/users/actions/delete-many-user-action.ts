import type { ActionFunctionArgs } from 'react-router'
import { UsersService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteManyUsersAction({ request }: ActionFunctionArgs) {
  const formData = await request.formData()
  const idsRaw = formData.get('ids')?.toString()
  if (!idsRaw) {
    return { success: false, message: 'No users selected' }
  }

  let ids: string[]
  try {
    ids = JSON.parse(idsRaw)
  } catch {
    return { success: false, message: 'Invalid user selection' }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      for (const id of ids) {
        await UsersService.deleteUser({
          client,
          path: { user_id: id },
        })
      }
    })
    return { success: true, message: `Deleted ${ids.length} user(s) successfully` }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
