import { useEffect } from 'react'
import { data, Form, Link, redirect, useActionData, useNavigation } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { LoginService } from '~/client'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { PasswordInput } from '~/components/ui/password-input'
import { AuthCard, AuthShell } from '~/features/auth/components/auth-shell'
import { redirectAuthenticatedUser } from '~/features/auth/loaders/redirect-authenticated-user'
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  serializeAuthCookie,
} from '~/lib/api-client.server'
import * as m from '~/paraglide/messages.js'
import type { Route } from './+types/login'

type LoginActionData = {
  error: string
}

const loginFormSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export async function loader({ request }: Route.LoaderArgs) {
  await redirectAuthenticatedUser(request)
  return null
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData()
  const parsed = loginFormSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!parsed.success) {
    return data<LoginActionData>({ error: m.login_invalid_credentials() }, { status: 400 })
  }

  try {
    const client = await getServerApiClient(request, { authenticated: false })
    const response = await LoginService.loginAccessToken({
      client,
      body: {
        username: parsed.data.email,
        password: parsed.data.password,
      },
    })

    const setCookie = await serializeAuthCookie(response.data.access_token)
    return redirect('/admin', {
      headers: {
        'Set-Cookie': setCookie,
      },
    })
  } catch (err) {
    const status = getApiErrorStatus(err)
    const message =
      status === 400 || status === 401
        ? extractApiErrorDetail(err) || m.login_invalid_credentials()
        : extractApiErrorDetail(err) || m.login_unexpected_error()
    return data<LoginActionData>({ error: message }, { status: status ?? 400 })
  }
}

export function meta() {
  return [
    { title: m.login_meta_title() },
    { name: 'description', content: m.login_meta_description() },
  ]
}

export default function Login() {
  const actionData = useActionData<LoginActionData>()
  const navigation = useNavigation()
  const isSubmitting = navigation.state === 'submitting'

  useEffect(() => {
    if (actionData?.error) {
      toast.error(m.login_failed_title(), {
        description: actionData.error,
      })
    }
  }, [actionData])

  return (
    <AuthShell>
      <AuthCard
        title={m.login_title()}
        description={m.login_description()}
        footer={
          <div className="w-full space-y-3 text-center text-sm text-muted-foreground">
            <p>
              {m.login_no_account()}{' '}
              <Link to="/register" className="font-semibold text-primary hover:underline">
                {m.login_sign_up()}
              </Link>
            </p>
            <Link to="/" className="inline-block font-medium text-primary hover:underline">
              {m.auth_back_to_home()}
            </Link>
          </div>
        }
      >
        <Form method="post">
          <div className="flex flex-col gap-5">
            <div className="space-y-2">
              <Label htmlFor="email">{m.auth_email()}</Label>
              <Input
                className="h-11"
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={m.auth_email_placeholder()}
                required
                disabled={isSubmitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{m.auth_password()}</Label>
              <PasswordInput
                className="h-11"
                id="password"
                name="password"
                autoComplete="current-password"
                placeholder="••••••••"
                required
                disabled={isSubmitting}
              />
            </div>
            {actionData?.error ? (
              <p
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {actionData.error}
              </p>
            ) : null}
            <Button type="submit" size="lg" className="mt-1 w-full" disabled={isSubmitting}>
              {isSubmitting ? m.login_submitting() : m.auth_sign_in()}
            </Button>
            <div className="text-center text-sm text-muted-foreground">
              <Link to="/forgot-password" className="font-medium text-primary hover:underline">
                {m.login_forgot_password()}
              </Link>
            </div>
          </div>
        </Form>
      </AuthCard>
    </AuthShell>
  )
}
