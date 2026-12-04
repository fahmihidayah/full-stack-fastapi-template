import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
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
import { currentUserQueryOptions } from "@/features/user/queries"
import { recoverPasswordFn } from "@/features/user/server/auth.functions"
import useCustomToast from "@/hooks/useCustomToast"
import { m } from "@/paraglide/messages"
import { handleError } from "@/utils"

const getFormSchema = () =>
  z.object({
    email: z.email({ message: m.validation_invalid_email() }),
  })

type FormData = z.infer<ReturnType<typeof getFormSchema>>

export const Route = createFileRoute("/recover-password")({
  component: RecoverPassword,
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
        title: m.recover_page_title(),
      },
    ],
  }),
})

function RecoverPassword() {
  const formSchema = getFormSchema()
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
    },
  })
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const recoverPassword = async (data: FormData) => {
    await recoverPasswordFn({
      data: { email: data.email },
    })
  }

  const mutation = useMutation({
    mutationFn: recoverPassword,
    onSuccess: () => {
      showSuccessToast(m.recover_email_sent_success())
      form.reset()
    },
    onError: handleError.bind(showErrorToast),
  })

  const onSubmit = async (data: FormData) => {
    if (mutation.isPending) return
    mutation.mutate(data)
  }

  return (
    <AuthLayout>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">{m.recover_heading()}</h1>
          </div>

          <div className="grid gap-4">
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

            <LoadingButton
              type="submit"
              className="w-full"
              loading={mutation.isPending}
            >
              {m.recover_submit()}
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
