import { fail, redirect } from "@sveltejs/kit"
import { LoginService } from "#lib/client"
import { recoverPasswordInputSchema } from "#lib/features/user/schemas"
import {
  extractApiErrorDetail,
  getServerApiClient,
} from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals }) => {
  if (locals.user) {
    redirect(303, "/admin")
  }
  return {}
}

export const actions: Actions = {
  default: async ({ request, cookies }) => {
    const formData = await request.formData()
    const email = formData.get("email")?.toString() ?? ""
    const parsed = recoverPasswordInputSchema.safeParse({ email })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid email address",
        email,
      })
    }

    try {
      const client = getServerApiClient(cookies, { authenticated: false })
      const response = await LoginService.recoverPassword({
        client,
        path: { email: parsed.data.email },
      })
      return {
        success:
          response.data.message ||
          "Password recovery email sent successfully",
      }
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to send recovery email",
        email,
      })
    }
  },
}
