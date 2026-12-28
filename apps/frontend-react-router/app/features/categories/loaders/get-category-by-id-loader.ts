import { CategoriesService, type CategoryPublic } from '~/client'
import {
  getApiErrorStatus,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function getCategoryByIdLoader(
  request: Request,
  id: string,
): Promise<CategoryPublic | null> {
  try {
    return await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      const response = await CategoriesService.readCategory({
        client,
        path: { id },
      })
      return response.data
    })
  } catch (err) {
    if (err instanceof Response) throw err
    const status = getApiErrorStatus(err)
    if (status === 400 || status === 404 || status === 422) {
      return null
    }
    throw err
  }
}
