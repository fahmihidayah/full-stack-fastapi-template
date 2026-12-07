import { zodResolver } from "@hookform/resolvers/zod"
import {
  createFileRoute,
  Link as RouterLink,
  redirect,
} from "@tanstack/react-router"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { AuthLayout } from "@/components/Common/AuthLayout"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { LoadingButton } from "@/components/ui/loading-button"
import { PasswordInput } from "@/components/ui/password-input"
import { GoogleLoginButton } from "@/features/user/components/GoogleLoginButton"
import useAuth from "@/features/user/hooks/useAuth"
import { currentUserQueryOptions } from "@/features/user/queries"
import { getAuthConfigFn } from "@/features/user/server/auth.functions"
import type { LoginCredentials as AccessToken } from "@/features/user/types"
import { m } from "@/paraglide/messages"

const getFormSchema = () =>
  z.object({
    username: z.email({ message: m.validation_invalid_email() }),
    password: z
      .string()
      .min(1, { message: m.validation_password_required() })
      .min(8, { message: m.validation_password_min() }),
  }) satisfies z.ZodType<AccessToken>

type FormData = z.infer<ReturnType<typeof getFormSchema>>

export const Route = createFileRoute("/login")({
  component: Login,
  loader: () => getAuthConfigFn(),
  beforeLoad: async ({ context }) => {
    const user = await context.queryClient.ensureQueryData(
      currentUserQueryOptions,
    )
    if (user) {
      throw redirect({
        to: "/admin",
      })
    }
  },
  head: () => ({
    meta: [
      {
        title: m.login_page_title(),
      },
    ],
  }),
})

function Login() {
  const { googleEnabled } = Route.useLoaderData()
  const { loginMutation } = useAuth()
  const formSchema = getFormSchema()
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    criteriaMode: "all",
    defaultValues: {
      username: "",
      password: "",
    },
  })

  const onSubmit = (data: FormData) => {
    if (loginMutation.isPending) return
    loginMutation.mutate(data)
  }

  return (
    <AuthLayout>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">{m.login_heading()}</h1>
          </div>

          <div className="grid gap-4">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{m.common_email()}</FormLabel>
                  <FormControl>
                    <Input
                      data-testid="email-input"
                      placeholder="user@example.com"
                      type="email"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center">
                    <FormLabel>{m.common_password()}</FormLabel>
                    <RouterLink
                      to="/recover-password"
                      className="ml-auto text-sm underline-offset-4 hover:underline"
                    >
                      {m.login_forgot_password()}
                    </RouterLink>
                  </div>
                  <FormControl>
                    <PasswordInput
                      data-testid="password-input"
                      placeholder={m.common_password()}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            <LoadingButton type="submit" loading={loginMutation.isPending}>
              {m.login_submit()}
            </LoadingButton>
          </div>

          {googleEnabled && <GoogleLoginButton />}

          <div className="text-center text-sm">
            {m.login_no_account()}{" "}
            <RouterLink to="/signup" className="underline underline-offset-4">
              {m.login_sign_up_link()}
            </RouterLink>
          </div>
        </form>
      </Form>
    </AuthLayout>
  )
}
