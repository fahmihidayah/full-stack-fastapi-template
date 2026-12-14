import type { ActionFunctionArgs } from 'react-router'
import { UsersService } from '~/client'
import { createRegisterUserSchema } from '~/features/users/schemas/form/user-schema'
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
} from '~/lib/api-client.server'

export type RegisterUserActionResult =
  | { success: true; email: string }
  | { success: false; error: string; status: number }

export async function registerUserAction({
  request,
}: ActionFunctionArgs): Promise<RegisterUserActionResult> {
  const formData = await request.formData()
  const schema = createRegisterUserSchema()
  const parsed = schema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid registration data'
    return { success: false, error: firstIssue, status: 400 }
  }

  try {
    const client = await getServerApiClient(request, { authenticated: false })
    await UsersService.registerUser({
      client,
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        full_name: parsed.data.name,
      },
    })
    return { success: true, email: parsed.data.email }
  } catch (err) {
    return {
      success: false,
      error: extractApiErrorDetail(err),
      status: getApiErrorStatus(err) ?? 400,
    }
  }
}
