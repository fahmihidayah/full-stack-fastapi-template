import { fail, redirect } from "@sveltejs/kit"
import { LoginService } from "#lib/client"
import { loginInputSchema } from "#lib/features/user/schemas"
import {
  extractApiErrorDetail,
  getServerApiClient,
  setAuthTokenCookie,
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
    const username = formData.get("username")?.toString() ?? ""
    const parsed = loginInputSchema.safeParse({
      username,
      password: formData.get("password")?.toString() ?? "",
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid credentials",
        username,
      })
    }

    try {
      const client = getServerApiClient(cookies, { authenticated: false })
      const response = await LoginService.loginAccessToken({
        client,
        body: {
          username: parsed.data.username,
          password: parsed.data.password,
        },
      })
      setAuthTokenCookie(cookies, response.data.access_token)
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Incorrect email or password",
        username,
      })
    }

    redirect(303, "/admin")
  },
}
