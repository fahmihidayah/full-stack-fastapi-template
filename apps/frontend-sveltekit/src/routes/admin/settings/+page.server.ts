import { fail, redirect } from "@sveltejs/kit"
import { UsersService } from "#lib/client"
import {
  updatePasswordMeInputSchema,
  updateUserMeInputSchema,
} from "#lib/features/user/schemas"
import {
  clearAuthTokenCookie,
  extractApiErrorDetail,
  getServerApiClient,
  requireLocalsUser,
  withApiAuthHandling,
} from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals }) => {
  const user = requireLocalsUser(locals)
  return { user }
}

export const actions: Actions = {
  updateProfile: async ({ request, locals, cookies }) => {
    requireLocalsUser(locals)
    const formData = await request.formData()
    const fullName = formData.get("full_name")?.toString() ?? ""
    const email = formData.get("email")?.toString() ?? ""

    const parsed = updateUserMeInputSchema.safeParse({
      full_name: fullName || null,
      email: email || null,
    })

    if (!parsed.success) {
      return fail(400, {
        section: "profile",
        error: parsed.error.issues[0]?.message ?? "Invalid input",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.updateUserMe({
          client,
          body: {
            full_name: parsed.data.full_name ?? null,
            email: parsed.data.email ?? null,
          },
        })
      })
    } catch (err) {
      return fail(400, {
        section: "profile",
        error: extractApiErrorDetail(err) || "Failed to update profile",
      })
    }

    return { section: "profile", success: "Profile updated successfully" }
  },

  changePassword: async ({ request, locals, cookies }) => {
    requireLocalsUser(locals)
    const formData = await request.formData()
    const currentPassword = formData.get("current_password")?.toString() ?? ""
    const newPassword = formData.get("new_password")?.toString() ?? ""
    const confirmPassword = formData.get("confirm_password")?.toString() ?? ""

    if (newPassword !== confirmPassword) {
      return fail(400, {
        section: "password",
        error: "The passwords don't match",
      })
    }

    const parsed = updatePasswordMeInputSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
    })
    if (!parsed.success) {
      return fail(400, {
        section: "password",
        error: parsed.error.issues[0]?.message ?? "Invalid password",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.updatePasswordMe({
          client,
          body: {
            current_password: parsed.data.current_password,
            new_password: parsed.data.new_password,
          },
        })
      })
    } catch (err) {
      return fail(400, {
        section: "password",
        error: extractApiErrorDetail(err) || "Incorrect current password",
      })
    }

    return { section: "password", success: "Password updated successfully" }
  },

  deleteAccount: async ({ locals, cookies }) => {
    const user = requireLocalsUser(locals)
    if (user.is_superuser) {
      return fail(403, {
        section: "danger",
        error: "Super users are not allowed to delete themselves",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.deleteUserMe({ client })
      })
    } catch (err) {
      return fail(400, {
        section: "danger",
        error: extractApiErrorDetail(err) || "Failed to delete account",
      })
    }

    clearAuthTokenCookie(cookies)
    redirect(303, "/login")
  },
}
