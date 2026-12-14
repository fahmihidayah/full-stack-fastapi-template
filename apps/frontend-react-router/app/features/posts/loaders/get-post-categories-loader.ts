import { CategoriesService, type CategoryPublic } from '~/client'
import { getServerApiClient, withApiAuthHandling } from '~/lib/api-client.server'

export async function getPostCategoriesLoader(request: Request): Promise<CategoryPublic[]> {
  return withApiAuthHandling(async () => {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await CategoriesService.readCategories({
      client,
      query: { skip: 0, limit: 100 },
    })
    return response.data.data
  })
}
