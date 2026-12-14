import { CategoriesService, type CategoryPublic } from '~/client'
import { getServerApiClient, withApiAuthHandling } from '~/lib/api-client.server'

export async function getCategoriesLoader(request: Request) {
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 10))
  const skip = (page - 1) * limit

  const data = await withApiAuthHandling(async () => {
    const client = await getServerApiClient(request, { authenticated: true })
    const response = await CategoriesService.readCategories({
      client,
      query: { skip, limit },
    })
    return response.data
  })

  return {
    docs: data.data as CategoryPublic[],
    totalDocs: data.count,
    limit,
    page,
    totalPages: Math.max(1, Math.ceil(data.count / limit)),
  }
}
