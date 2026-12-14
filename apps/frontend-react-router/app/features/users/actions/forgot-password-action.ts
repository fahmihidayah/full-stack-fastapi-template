import { type ActionFunctionArgs, data } from 'react-router'
import { z } from 'zod'
import { LoginService } from '~/client'
import { extractApiErrorDetail, getServerApiClient } from '~/lib/api-client.server'

export type TForgotPasswordActionResponse = {
  success: boolean
  message?: string
  errors?: {
    email?: string[]
  }
}

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
})

export async function forgotPasswordAction({ request }: ActionFunctionArgs) {
  const formData = await request.formData()
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get('email'),
  })

  if (!parsed.success) {
    return data<TForgotPasswordActionResponse>(
      {
        success: false,
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    )
  }

  try {
    const client = await getServerApiClient(request, { authenticated: false })
    const response = await LoginService.recoverPassword({
      client,
      path: { email: parsed.data.email },
    })

    return data<TForgotPasswordActionResponse>({
      success: true,
      message:
        response.data.message ||
        'If that email is registered, we sent a password recovery link.',
    })
  } catch (err) {
    return data<TForgotPasswordActionResponse>(
      {
        success: false,
        message: extractApiErrorDetail(err),
      },
      { status: 400 },
    )
  }
}
