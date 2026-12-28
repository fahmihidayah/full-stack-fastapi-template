import { fail, redirect } from "@sveltejs/kit"
import { UsersService } from "#lib/client"
import { registerInputSchema } from "#lib/features/user/schemas"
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
    const fullName = formData.get("full_name")?.toString() ?? ""
    const email = formData.get("email")?.toString() ?? ""
    const password = formData.get("password")?.toString() ?? ""
    const confirmPassword = formData.get("confirm_password")?.toString() ?? ""

    if (password !== confirmPassword) {
      return fail(400, {
        error: "The passwords don't match",
        full_name: fullName,
        email,
      })
    }

    const parsed = registerInputSchema.safeParse({
      email,
      password,
      full_name: fullName || null,
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid input",
        full_name: fullName,
        email,
      })
    }

    try {
      const client = getServerApiClient(cookies, { authenticated: false })
      await UsersService.registerUser({
        client,
        body: {
          email: parsed.data.email,
          password: parsed.data.password,
          full_name: parsed.data.full_name ?? null,
        },
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to register user",
        full_name: fullName,
        email,
      })
    }

    redirect(303, "/login")
  },
}
