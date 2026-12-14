import { z } from 'zod'
import { PostsService } from '~/client'
import { EMPTY_RICH_TEXT } from '~/components/RichText/nodes'
import type { PostActionResult } from '~/features/posts/components/PostComposer'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

const updatePostSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(255),
  content: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : EMPTY_RICH_TEXT)),
  status: z.enum(['draft', 'published']).default('draft'),
  category_id: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
})

export async function updatePostAction(request: Request, id: string): Promise<PostActionResult> {
  const formData = await request.formData()
  const rawCategoryId =
    formData.get('category_id')?.toString() ?? formData.get('categoryId')?.toString() ?? ''
  const parsed = updatePostSchema.safeParse({
    title: formData.get('title'),
    content: formData.get('content')?.toString() ?? '',
    status: formData.get('status') || 'draft',
    category_id: rawCategoryId,
  })

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid post data'
    return {
      success: false,
      error: firstIssue,
    }
  }

  try {
    const post = await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      const response = await PostsService.updatePost({
        client,
        path: { id },
        body: {
          title: parsed.data.title,
          content: parsed.data.content,
          status: parsed.data.status,
          category_id: parsed.data.category_id,
        },
      })
      return response.data
    })
    return { success: true, post }
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false,
      error: extractApiErrorDetail(err),
    }
  }
}
