import { fail, redirect } from "@sveltejs/kit"
import { loginInputSchema } from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import { db } from "#lib/server/database"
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
    const parsed = loginInputSchema.safeParse({
      username: formData.get("username")?.toString() ?? "",
      password: formData.get("password")?.toString() ?? "",
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid credentials",
        username: formData.get("username")?.toString() ?? "",
      })
    }

    const email = parsed.data.username.trim().toLowerCase()
    const existing = await db.query.users.findFirst({ where: { email } })
    if (existing?.banned) {
      return fail(403, { error: "Inactive user", username: email })
    }

    try {
      await auth.api.signInEmail({
        body: { email, password: parsed.data.password },
        headers: request.headers,
      })
    } catch (err) {
      const message =
        (err as { body?: { message?: string }; message?: string })?.body
          ?.message ??
        (err as Error)?.message ??
        "Incorrect email or password"
      return fail(400, { error: message, username: email })
    }

    redirect(303, "/admin")
  },
}
