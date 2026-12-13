import { fail, redirect } from "@sveltejs/kit"
import { registerInputSchema } from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals }) => {
  if (locals.user) {
    redirect(303, "/admin")
  }
  return {}
}

export const actions: Actions = {
  default: async ({ request }) => {
    const formData = await request.formData()
    const email = formData.get("email")?.toString() ?? ""
    const password = formData.get("password")?.toString() ?? ""
    const confirmPassword = formData.get("confirm_password")?.toString() ?? ""
    const fullName = formData.get("full_name")?.toString() ?? ""

    if (password !== confirmPassword) {
      return fail(400, {
        error: "The passwords don't match",
        email,
        full_name: fullName,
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
        email,
        full_name: fullName,
      })
    }

    try {
      await auth.api.signUpEmail({
        body: {
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
          name: parsed.data.full_name?.trim() || parsed.data.email.split("@")[0] || "User",
        },
        headers: request.headers,
      })
    } catch (err) {
      const message =
        (err as { body?: { message?: string }; message?: string })?.body
          ?.message ??
        (err as Error)?.message ??
        "Could not create account"
      return fail(400, { error: message, email, full_name: fullName })
    }

    redirect(303, "/login")
  },
}
