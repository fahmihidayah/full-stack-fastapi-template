import type { LoaderFunctionArgs } from 'react-router'
import { UsersService } from '~/client'
import type { AppUser } from '~/features/users/types'
import { getServerApiClient, withApiAuthHandling } from '~/lib/api-client.server'

export async function getUsersLoader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 10))
  const skip = (page - 1) * limit

  const data = await withApiAuthHandling(async () => {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await UsersService.readUsers({
      client,
      query: { skip, limit },
    })
    return response.data
  })

  const totalPages = Math.max(1, Math.ceil(data.count / limit))

  return {
    success: true,
    data: {
      docs: data.data as AppUser[],
      totalDocs: data.count,
      limit,
      page,
      totalPages,
    },
  }
}
