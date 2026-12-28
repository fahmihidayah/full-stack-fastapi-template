import type { LoaderFunctionArgs } from 'react-router'
import { UsersService } from '~/client'
import type { AppUser } from '~/features/users/types'
import {
  getApiErrorStatus,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function getUserByIdLoader({ request, params }: LoaderFunctionArgs) {
  const id = params.id
  if (!id) {
    return { success: false, data: undefined as AppUser | undefined }
  }

  try {
    const user = await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      const response = await UsersService.readUserById({
        client,
        path: { user_id: id },
      })
      return response.data
    })
    return { success: true, data: user as AppUser }
  } catch (err) {
    if (err instanceof Response) throw err
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 422) {
      return { success: false, data: undefined as AppUser | undefined }
    }
    throw err
  }
}
