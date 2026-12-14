import { type ActionFunctionArgs, redirect } from 'react-router'
import { z } from 'zod'
import { UsersService } from '~/client'
import {
  extractApiErrorDetail,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'

const updateUserSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(255),
  email: z.string().trim().email('Please enter a valid email address'),
  is_superuser: z.boolean(),
  is_active: z.boolean(),
  password: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine((v) => !v || v.length >= 8, 'Password must be at least 8 characters'),
})

export async function updateUserAction({ request, params }: ActionFunctionArgs) {
  const id = params.id
  if (!id) {
    return { success: false as const, errors: 'User ID is required' }
  }

  const formData = await request.formData()
  const parsed = updateUserSchema.safeParse({
    full_name: formData.get('name'),
    email: formData.get('email'),
    is_superuser: formData.get('is_superuser') === 'on' || formData.get('is_superuser') === 'true',
    is_active: formData.get('is_active') === 'on' || formData.get('is_active') === 'true',
    password: formData.get('password')?.toString() ?? '',
  })

  if (!parsed.success) {
    return {
      success: false as const,
      errors: parsed.error.issues.map((i) => i.message).join(', '),
    }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await UsersService.updateUser({
        client,
        path: { user_id: id },
        body: {
          full_name: parsed.data.full_name,
          email: parsed.data.email,
          is_superuser: parsed.data.is_superuser,
          is_active: parsed.data.is_active,
          ...(parsed.data.password ? { password: parsed.data.password } : {}),
        },
      })
    })
    return redirect('/admin/users')
  } catch (err) {
    if (err instanceof Response) throw err
    return {
      success: false as const,
      errors: extractApiErrorDetail(err),
    }
  }
}
