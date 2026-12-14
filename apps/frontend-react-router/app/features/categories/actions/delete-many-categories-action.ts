import { CategoriesService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

export async function deleteManyCategoriesAction(request: Request, ids: string[]) {
  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      for (const id of ids) {
        await CategoriesService.deleteCategory({
          client,
          path: { id },
        })
      }
    })
    return { success: true, message: `Deleted ${ids.length} categories successfully` }
  } catch (err) {
    if (err instanceof Response) throw err
    return { success: false, message: extractApiErrorDetail(err) }
  }
}
