import { fail, redirect } from "@sveltejs/kit"
import { resetPasswordInputSchema } from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, url }) => {
  if (locals.user) {
    redirect(303, "/admin")
  }
  return {
    token: url.searchParams.get("token") ?? "",
  }
}

export const actions: Actions = {
  default: async ({ request }) => {
    const formData = await request.formData()
    const token = formData.get("token")?.toString() ?? ""
    const newPassword = formData.get("new_password")?.toString() ?? ""
    const confirmPassword = formData.get("confirm_password")?.toString() ?? ""

    if (newPassword !== confirmPassword) {
      return fail(400, { error: "The passwords don't match" })
    }

    const parsed = resetPasswordInputSchema.safeParse({
      token,
      new_password: newPassword,
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid reset token or password",
      })
    }

    try {
      await auth.api.resetPassword({
        body: {
          token: parsed.data.token,
          newPassword: parsed.data.new_password,
        },
        headers: request.headers,
      })
    } catch (err) {
      const message =
        (err as { body?: { message?: string }; message?: string })?.body
          ?.message ??
        (err as Error)?.message ??
        "Failed to reset password"
      return fail(400, { error: message })
    }

    redirect(303, "/login")
  },
}
