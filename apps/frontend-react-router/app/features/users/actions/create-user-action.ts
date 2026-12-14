import type { ActionFunctionArgs } from 'react-router'
import { z } from 'zod'
import { UsersService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

const createUserSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(255),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  is_superuser: z.boolean().default(false),
  is_active: z.boolean().default(true),
})

export async function createUserAction({ request }: ActionFunctionArgs) {
  const formData = await request.formData()
  const parsed = createUserSchema.safeParse({
    full_name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
    is_superuser: formData.get('is_superuser') === 'on' || formData.get('is_superuser') === 'true',
    is_active: formData.get('is_active') !== 'false',
  })

  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues.map((i) => i.message).join(', '),
    }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await UsersService.createUser({
        client,
        body: parsed.data,
      })
    })
    return { success: true as const }
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false as const,
      error: extractApiErrorDetail(err),
    }
  }
}
