import { fail, redirect } from "@sveltejs/kit"
import { recoverPasswordInputSchema } from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import { env } from "#lib/server/env"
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
    const parsed = recoverPasswordInputSchema.safeParse({ email })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid email",
        email,
      })
    }

    try {
      await auth.api.requestPasswordReset({
        body: {
          email: parsed.data.email.trim().toLowerCase(),
          redirectTo: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/reset-password`,
        },
        headers: request.headers,
      })
    } catch (err) {
      const message =
        (err as { body?: { message?: string }; message?: string })?.body
          ?.message ??
        (err as Error)?.message ??
        "Failed to send password recovery email"
      return fail(400, { error: message, email })
    }

    return { success: true }
  },
}
