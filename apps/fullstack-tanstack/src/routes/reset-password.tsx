import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import {
  createFileRoute,
  Link as RouterLink,
  redirect,
  useNavigate,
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
import { LoadingButton } from "@/components/ui/loading-button"
import { PasswordInput } from "@/components/ui/password-input"
import { currentUserQueryOptions } from "@/features/user/queries"
import { resetPasswordFn } from "@/features/user/server/auth.functions"
import useCustomToast from "@/hooks/useCustomToast"
import { m } from "@/paraglide/messages"
import { handleError } from "@/utils"

const searchSchema = z.object({
  token: z.string().catch(""),
})

const getFormSchema = () =>
  z
    .object({
      new_password: z
        .string()
        .min(1, { message: m.validation_password_required() })
        .min(8, { message: m.validation_password_min() }),
      confirm_password: z
        .string()
        .min(1, { message: m.validation_password_confirm_required() }),
    })
    .refine((data) => data.new_password === data.confirm_password, {
      message: m.validation_passwords_mismatch(),
      path: ["confirm_password"],
    })

type FormData = z.infer<ReturnType<typeof getFormSchema>>

export const Route = createFileRoute("/reset-password")({
  component: ResetPassword,
  validateSearch: searchSchema,
  beforeLoad: async ({ context, search }) => {
    const user = await context.queryClient.ensureQueryData(
      currentUserQueryOptions,
    )
    if (user) {
      throw redirect({ to: "/admin" })
    }
    if (!search.token) {
      throw redirect({ to: "/login" })
    }
  },
  head: () => ({
    meta: [
      {
        title: m.reset_page_title(),
      },
    ],
  }),
})

function ResetPassword() {
  const { token } = Route.useSearch()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const navigate = useNavigate()
  const formSchema = getFormSchema()

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    criteriaMode: "all",
    defaultValues: {
      new_password: "",
      confirm_password: "",
    },
  })

  const mutation = useMutation({
    mutationFn: (data: { new_password: string; token: string }) =>
      resetPasswordFn({ data }),
    onSuccess: () => {
      showSuccessToast(m.settings_password_updated_success())
      form.reset()
      navigate({ to: "/login" })
    },
    onError: handleError.bind(showErrorToast),
  })

  const onSubmit = (data: FormData) => {
    mutation.mutate({ new_password: data.new_password, token })
  }

  return (
    <AuthLayout>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">{m.reset_heading()}</h1>
          </div>

          <div className="grid gap-4">
            <FormField
              control={form.control}
              name="new_password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{m.settings_new_password()}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      data-testid="new-password-input"
                      placeholder={m.settings_new_password()}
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
              loading={mutation.isPending}
            >
              {m.reset_submit()}
            </LoadingButton>
          </div>

          <div className="text-center text-sm">
            {m.recover_remember_password()}{" "}
            <RouterLink to="/login" className="underline underline-offset-4">
              {m.signup_log_in_link()}
            </RouterLink>
          </div>
        </form>
      </Form>
    </AuthLayout>
  )
}
