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
import { m } from "@/paraglide/messages"

const getFormSchema = () =>
  z
    .object({
      email: z.email({ message: m.validation_invalid_email() }),
      full_name: z
        .string()
        .min(1, { message: m.validation_full_name_required() }),
      password: z
        .string()
        .min(1, { message: m.validation_password_required() })
        .min(8, { message: m.validation_password_min() }),
      confirm_password: z
        .string()
        .min(1, { message: m.validation_password_confirm_required() }),
    })
    .refine((data) => data.password === data.confirm_password, {
      message: m.validation_passwords_mismatch(),
      path: ["confirm_password"],
    })

type FormData = z.infer<ReturnType<typeof getFormSchema>>

export const Route = createFileRoute("/signup")({
  component: SignUp,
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
        title: m.signup_page_title(),
      },
    ],
  }),
})

function SignUp() {
  const { googleEnabled } = Route.useLoaderData()
  const { signUpMutation } = useAuth()
  const formSchema = getFormSchema()
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    criteriaMode: "all",
    defaultValues: {
      email: "",
      full_name: "",
      password: "",
      confirm_password: "",
    },
  })

  const onSubmit = (data: FormData) => {
    if (signUpMutation.isPending) return

    // exclude confirm_password from submission data
    const { confirm_password: _confirm_password, ...submitData } = data
    signUpMutation.mutate(submitData)
  }

  return (
    <AuthLayout>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">{m.signup_heading()}</h1>
          </div>

          <div className="grid gap-4">
            <FormField
              control={form.control}
              name="full_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{m.common_full_name()}</FormLabel>
                  <FormControl>
                    <Input
                      data-testid="full-name-input"
                      placeholder={m.signup_full_name_placeholder()}
                      type="text"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="email"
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
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{m.common_password()}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      data-testid="password-input"
                      placeholder={m.common_password()}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirm_password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{m.common_confirm_password()}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      data-testid="confirm-password-input"
                      placeholder={m.common_confirm_password()}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <LoadingButton
              type="submit"
              className="w-full"
              loading={signUpMutation.isPending}
            >
              {m.signup_submit()}
            </LoadingButton>
          </div>

          {googleEnabled && <GoogleLoginButton />}

          <div className="text-center text-sm">
            {m.signup_already_have_account()}{" "}
            <RouterLink to="/login" className="underline underline-offset-4">
              {m.signup_log_in_link()}
            </RouterLink>
          </div>
        </form>
      </Form>
    </AuthLayout>
  )
}
