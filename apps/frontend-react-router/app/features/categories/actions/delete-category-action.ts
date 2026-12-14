import { CategoriesService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteCategoryAction(request: Request, id: string) {
  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await CategoriesService.deleteCategory({
        client,
        path: { id },
      })
    })
    return { success: true, message: 'Category deleted successfully' }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
