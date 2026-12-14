import { CheckCircle2, KeyRound, Trash2, UserRound } from 'lucide-react'
import { useState } from 'react'
import {
  type UNSAFE_DataWithResponseInit as DataWithResponseInit,
  data,
  Form,
  Link,
  redirect,
  useActionData,
  useNavigation,
  useOutlet,
} from 'react-router'
import z from 'zod'
import { UsersService } from '~/client'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog'
import { Button } from '~/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { userContext } from '~/features/users/contexts'
import {
  clearAuthCookie,
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  withApiAuthHandling,
} from '~/lib/api-client.server'
import * as m from '~/paraglide/messages.js'
import type { Route } from './+types/settings'

type SettingsActionData =
  | { success: true; intent: 'profile' }
  | {
      success: false
      intent: 'delete' | 'profile'
      errors: {
        email?: string[]
        form?: string[]
        name?: string[]
      }
    }

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
  email: z.string().trim().email('Please enter a valid email address'),
})

export function meta() {
  return [
    { title: m.settings_meta_title() },
    { name: 'description', content: m.settings_meta_description() },
  ]
}

export async function loader({ context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  if (!authSession?.user) throw redirect('/login')

  return {
    user: authSession.user,
  }
}

export async function action({
  context,
  request,
}: Route.ActionArgs): Promise<
  Response | SettingsActionData | DataWithResponseInit<SettingsActionData>
> {
  const authSession = context.get(userContext)
  if (!authSession?.user) throw redirect('/login')

  const formData = await request.formData()
  const intent = formData.get('intent')

  if (intent === 'deleteAccount') {
    const confirmation = formData.get('confirmation')
    const normalizedConfirmation =
      typeof confirmation === 'string' ? confirmation.trim().toLowerCase() : ''
    if (normalizedConfirmation !== authSession.user.email.trim().toLowerCase()) {
      return {
        success: false,
        intent: 'delete',
        errors: { email: [m.settings_delete_account_confirmation_mismatch()] },
      }
    }

    try {
      await withApiAuthHandling(async () => {
        const client = await getServerApiClient(request, { authenticated: true })
        await UsersService.deleteUserMe({ client })
      })
    } catch (err) {
      if (err instanceof Response) throw err
      return data<SettingsActionData>(
        {
          success: false,
          intent: 'delete',
          errors: { form: [extractApiErrorDetail(err) || m.settings_delete_account_error()] },
        },
        { status: getApiErrorStatus(err) ?? 400 },
      )
    }

    return redirect('/login', {
      headers: {
        'Set-Cookie': await clearAuthCookie(),
      },
    })
  }

  const parsed = updateProfileSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
  })

  if (!parsed.success) {
    return {
      success: false,
      intent: 'profile',
      errors: parsed.error.flatten().fieldErrors,
    }
  }

  try {
    await withApiAuthHandling(async () => {
      const client = await getServerApiClient(request, { authenticated: true })
      await UsersService.updateUserMe({
        client,
        body: {
          full_name: parsed.data.name,
          email: parsed.data.email,
        },
      })
    })
    return { success: true, intent: 'profile' }
  } catch (err) {
    if (err instanceof Response) throw err
    return data<SettingsActionData>(
      {
        success: false,
        intent: 'profile',
        errors: { form: [extractApiErrorDetail(err)] },
      },
      { status: getApiErrorStatus(err) ?? 400 },
    )
  }
}

export default function AccountSettingsPage({ loaderData }: Route.ComponentProps) {
  const outlet = useOutlet()
  const actionData = useActionData<SettingsActionData>()
  const navigation = useNavigation()
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const isSubmitting = navigation.state === 'submitting'

  if (outlet) {
    return outlet
  }

  const { user } = loaderData

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{m.settings_title()}</h1>
          <p className="text-sm text-muted-foreground">{m.settings_description()}</p>
        </div>
        <Button asChild variant="outline">
          <Link to="/admin">{m.user_menu_dashboard()}</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserRound className="size-5 text-primary" />
            {m.settings_profile_title()}
          </CardTitle>
          <CardDescription>{m.settings_profile_description()}</CardDescription>
        </CardHeader>
        <Form method="post">
          <input type="hidden" name="intent" value="updateProfile" />
          <CardContent className="space-y-4">
            {actionData?.success && actionData.intent === 'profile' ? (
              <div className="flex items-center gap-2 rounded-lg border border-brand-mint/40 bg-accent px-4 py-3 text-sm text-accent-foreground">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{m.settings_profile_updated()}</span>
              </div>
            ) : null}

            {actionData &&
            !actionData.success &&
            actionData.intent === 'profile' &&
            actionData.errors.form?.[0] ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {actionData.errors.form[0]}
              </p>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="name">{m.register_name()}</Label>
              <Input
                id="name"
                name="name"
                defaultValue={user.full_name ?? ''}
                required
                disabled={isSubmitting}
              />
              {actionData &&
              !actionData.success &&
              actionData.intent === 'profile' &&
              actionData.errors.name?.[0] ? (
                <p className="text-sm text-destructive">{actionData.errors.name[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{m.auth_email()}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                defaultValue={user.email}
                required
                disabled={isSubmitting}
              />
              {actionData &&
              !actionData.success &&
              actionData.intent === 'profile' &&
              actionData.errors.email?.[0] ? (
                <p className="text-sm text-destructive">{actionData.errors.email[0]}</p>
              ) : null}
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={isSubmitting}>
              {m.settings_save_changes()}
            </Button>
          </CardFooter>
        </Form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-5 text-primary" />
            {m.settings_password_title()}
          </CardTitle>
          <CardDescription>{m.settings_password_description()}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild variant="outline">
            <Link to="/account/settings/change-password">{m.change_password_title()}</Link>
          </Button>
        </CardFooter>
      </Card>

      {!user.is_superuser ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="size-5" />
              {m.settings_delete_account_title()}
            </CardTitle>
            <CardDescription>{m.settings_delete_account_description()}</CardDescription>
          </CardHeader>
          <CardFooter>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">{m.settings_delete_account_action()}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{m.settings_delete_account_title()}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {m.settings_delete_account_dialog_description()}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <Form method="post" className="space-y-4">
                  <input type="hidden" name="intent" value="deleteAccount" />
                  <Input
                    name="confirmation"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder={user.email}
                  />
                  {actionData &&
                  !actionData.success &&
                  actionData.intent === 'delete' &&
                  (actionData.errors.email?.[0] || actionData.errors.form?.[0]) ? (
                    <p className="text-sm text-destructive">
                      {actionData.errors.email?.[0] || actionData.errors.form?.[0]}
                    </p>
                  ) : null}
                  <AlertDialogFooter>
                    <AlertDialogCancel type="button">{m.settings_cancel()}</AlertDialogCancel>
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={
                        isSubmitting ||
                        deleteConfirm.trim().toLowerCase() !== user.email.trim().toLowerCase()
                      }
                    >
                      {m.settings_delete_account_action()}
                    </Button>
                  </AlertDialogFooter>
                </Form>
              </AlertDialogContent>
            </AlertDialog>
          </CardFooter>
        </Card>
      ) : null}
    </div>
  )
}
