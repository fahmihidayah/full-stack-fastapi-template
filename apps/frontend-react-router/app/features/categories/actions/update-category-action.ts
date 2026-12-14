import { type ActionFunctionArgs, redirect } from 'react-router'
import { z } from 'zod'
import { CategoriesService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'
import { createSlugFrom } from '~/utils/slug'

const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  slug: z.string().trim().max(100).optional(),
  description: z.string().trim().max(500).optional(),
})

export async function updateCategoryAction({ request, params }: ActionFunctionArgs) {
  const id = params.id
  if (!id) {
    return { success: false as const, errors: { name: ['Category ID is required'] } }
  }

  const formData = await request.formData()
  const parsed = updateCategorySchema.safeParse({
    name: formData.get('name') ?? formData.get('title'),
    slug: formData.get('slug')?.toString() || undefined,
    description: formData.get('description')?.toString() || undefined,
  })

  if (!parsed.success) {
    return {
      success: false as const,
      errors: parsed.error.flatten().fieldErrors,
    }
  }

  const slug = parsed.data.slug || createSlugFrom(parsed.data.name)

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await CategoriesService.updateCategory({
        client,
        path: { id },
        body: {
          name: parsed.data.name,
          slug,
          description: parsed.data.description || null,
        },
      })
    })
    return redirect('/admin/categories')
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false as const,
      errors: { name: [extractApiErrorDetail(err)] },
    }
  }
}
