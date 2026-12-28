import { redirect } from "@sveltejs/kit"
import { clearAuthTokenCookie } from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async () => {
  redirect(303, "/login")
}

export const actions: Actions = {
  default: async ({ cookies }) => {
    clearAuthTokenCookie(cookies)
    redirect(303, "/login")
  },
}
