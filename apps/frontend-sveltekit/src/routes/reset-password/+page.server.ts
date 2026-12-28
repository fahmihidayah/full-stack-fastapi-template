import { fail, redirect } from "@sveltejs/kit"
import { LoginService } from "#lib/client"
import { resetPasswordInputSchema } from "#lib/features/user/schemas"
import {
  extractApiErrorDetail,
  getServerApiClient,
} from "#lib/server/api-client"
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
  default: async ({ request, cookies }) => {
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
        error: parsed.error.issues[0]?.message ?? "Invalid reset request",
      })
    }

    try {
      const client = getServerApiClient(cookies, { authenticated: false })
      await LoginService.resetPassword({
        client,
        body: {
          token: parsed.data.token,
          new_password: parsed.data.new_password,
        },
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Invalid or expired reset token",
      })
    }

    redirect(303, "/login")
  },
}
