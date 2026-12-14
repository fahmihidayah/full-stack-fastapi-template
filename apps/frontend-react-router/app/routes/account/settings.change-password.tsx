import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react'
import {
  type UNSAFE_DataWithResponseInit as DataWithResponseInit,
  data,
  Form,
  Link,
  useActionData,
  useNavigation,
} from 'react-router'
import z from 'zod'
import { UsersService } from '~/client'
import { Button } from '~/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '~/components/ui/card'
import { Label } from '~/components/ui/label'
import { PasswordInput } from '~/components/ui/password-input'
import { userContext } from '~/features/users/contexts'
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'
import * as m from '~/paraglide/messages.js'
import type { Route } from './+types/settings.change-password'

function createChangePasswordSchema() {
  return z
    .object({
      currentPassword: z.string().min(8, m.change_password_validation_current_required()),
      newPassword: z
        .string()
        .min(8, m.change_password_validation_new_min())
        .max(128, m.change_password_validation_new_max()),
      confirmPassword: z.string().min(1, m.change_password_validation_confirm_required()),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: m.change_password_validation_mismatch(),
      path: ['confirmPassword'],
    })
}

type ChangePasswordActionData =
  | { success: true }
  | {
      success: false
      errors: {
        currentPassword?: string[]
        newPassword?: string[]
        confirmPassword?: string[]
        form?: string[]
      }
    }

export function meta() {
  return [
    { title: m.change_password_meta_title() },
    { name: 'description', content: m.change_password_meta_description() },
  ]
}

export async function loader({ context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  if (!authSession?.user) throw data(null, { status: 401 })
  return null
}

export async function action({
  context,
  request,
}: Route.ActionArgs): Promise<
  ChangePasswordActionData | DataWithResponseInit<ChangePasswordActionData>
> {
  const userId = context.get(userContext)?.user?.id
  if (!userId) {
    return data<ChangePasswordActionData>(
      { success: false, errors: { form: [m.change_password_error()] } },
      { status: 401 },
    )
  }

  const formData = await request.formData()
  const result = createChangePasswordSchema().safeParse(Object.fromEntries(formData))

  if (!result.success) {
    return { success: false, errors: result.error.flatten().fieldErrors }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await UsersService.updatePasswordMe({
        client,
        body: {
          current_password: result.data.currentPassword,
          new_password: result.data.newPassword,
        },
      })
    })
    return { success: true }
  } catch (err) {
    if (err instanceof Response) throw err
    return data<ChangePasswordActionData>(
      {
        success: false,
        errors: { form: [extractApiErrorDetail(err) || m.change_password_error()] },
      },
      { status: getApiErrorStatus(err) ?? 400 },
    )
  }
}

export default function ChangePasswordPage() {
  const actionData = useActionData<ChangePasswordActionData>()
  const navigation = useNavigation()
  const isSubmitting = navigation.state === 'submitting'

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6">
        <Button asChild variant="ghost" size="sm">
          <Link to="/account/settings">
            <ArrowLeft className="size-4" />
            {m.change_password_back_to_settings()}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            {m.change_password_title()}
          </CardTitle>
          <CardDescription>{m.change_password_description()}</CardDescription>
        </CardHeader>

        <Form method="post">
          <CardContent className="space-y-4">
            {actionData?.success ? (
              <div className="flex items-center gap-2 rounded-lg border border-brand-mint/40 bg-accent px-4 py-3 text-sm text-accent-foreground">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{m.change_password_success()}</span>
              </div>
            ) : null}

            {actionData && !actionData.success && actionData.errors.form?.[0] ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {actionData.errors.form[0]}
              </p>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="currentPassword">{m.change_password_current_label()}</Label>
              <PasswordInput
                id="currentPassword"
                name="currentPassword"
                autoComplete="current-password"
                required
                disabled={isSubmitting}
              />
              {actionData && !actionData.success && actionData.errors.currentPassword?.[0] ? (
                <p className="text-sm text-destructive">{actionData.errors.currentPassword[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="newPassword">{m.change_password_new_label()}</Label>
              <PasswordInput
                id="newPassword"
                name="newPassword"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
              />
              {actionData && !actionData.success && actionData.errors.newPassword?.[0] ? (
                <p className="text-sm text-destructive">{actionData.errors.newPassword[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{m.change_password_confirm_label()}</Label>
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
              />
              {actionData && !actionData.success && actionData.errors.confirmPassword?.[0] ? (
                <p className="text-sm text-destructive">{actionData.errors.confirmPassword[0]}</p>
              ) : null}
            </div>
          </CardContent>

          <CardFooter>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? m.change_password_changing() : m.change_password_submit()}
            </Button>
          </CardFooter>
        </Form>
      </Card>
    </div>
  )
}
