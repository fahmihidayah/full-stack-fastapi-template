import { redirect } from 'react-router'
import { z } from 'zod'
import { PostsService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

const updatePostSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(255),
  content: z.string().min(1, 'Content is required'),
  status: z.enum(['draft', 'published']).default('draft'),
  category_id: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
})

export async function updatePostAction(request: Request, id: string) {
  const formData = await request.formData()
  const parsed = updatePostSchema.safeParse({
    title: formData.get('title'),
    content: formData.get('content'),
    status: formData.get('status') || 'draft',
    category_id: formData.get('categoryId')?.toString() ?? '',
  })

  if (!parsed.success) {
    return {
      success: false as const,
      errors: parsed.error.flatten().fieldErrors,
    }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await PostsService.updatePost({
        client,
        path: { id },
        body: {
          title: parsed.data.title,
          content: parsed.data.content,
          status: parsed.data.status,
          category_id: parsed.data.category_id,
        },
      })
    })
    return redirect('/admin/posts')
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false as const,
      errors: { title: [extractApiErrorDetail(err)] },
    }
  }
}
