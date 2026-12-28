import { fail } from "@sveltejs/kit"
import { UsersService } from "#lib/client"
import {
  createUserInputSchema,
  updateUserInputSchema,
} from "#lib/features/user/schemas"
import {
  extractApiErrorDetail,
  getServerApiClient,
  requireLocalsAdmin,
  withApiAuthHandling,
} from "#lib/server/api-client"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
  const currentUser = requireLocalsAdmin(locals)
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1)
  const pageSize = Math.min(
    100,
    Math.max(5, Number(url.searchParams.get("size")) || 10),
  )
  const skip = (page - 1) * pageSize

  const result = await withApiAuthHandling(cookies, async () => {
    const client = getServerApiClient(cookies, { authenticated: true })
    const res = await UsersService.readUsers({
      client,
      query: { skip, limit: pageSize },
    })
    return res.data
  })

  return {
    currentUser,
    users: result.data,
    total: result.count,
    page,
    pageSize,
  }
}

export const actions: Actions = {
  create: async ({ request, locals, cookies }) => {
    requireLocalsAdmin(locals)
    const formData = await request.formData()
    const parsed = createUserInputSchema.safeParse({
      email: formData.get("email")?.toString() ?? "",
      password: formData.get("password")?.toString() ?? "",
      full_name: formData.get("full_name")?.toString() || null,
      is_superuser: formData.get("is_superuser") === "on",
      is_active: formData.get("is_active") === "on",
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid user data",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.createUser({
          client,
          body: {
            email: parsed.data.email,
            password: parsed.data.password,
            full_name: parsed.data.full_name ?? null,
            is_superuser: parsed.data.is_superuser,
            is_active: parsed.data.is_active,
          },
        })
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to create user",
      })
    }

    return { success: "User created successfully" }
  },

  update: async ({ request, locals, cookies }) => {
    requireLocalsAdmin(locals)
    const formData = await request.formData()
    const rawPassword = formData.get("password")?.toString().trim()
    const parsed = updateUserInputSchema.safeParse({
      user_id: formData.get("user_id")?.toString() ?? "",
      email: formData.get("email")?.toString() || null,
      full_name: formData.get("full_name")?.toString() || null,
      password: rawPassword ? rawPassword : null,
      is_superuser: formData.get("is_superuser") === "on",
      is_active: formData.get("is_active") === "on",
    })

    if (!parsed.success) {
      return fail(400, {
        error: parsed.error.issues[0]?.message ?? "Invalid update data",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.updateUser({
          client,
          path: { user_id: parsed.data.user_id },
          body: {
            email: parsed.data.email ?? undefined,
            full_name: parsed.data.full_name ?? undefined,
            password: parsed.data.password ?? undefined,
            is_superuser: parsed.data.is_superuser,
            is_active: parsed.data.is_active,
          },
        })
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to update user",
      })
    }

    return { success: "User updated successfully" }
  },

  delete: async ({ request, locals, cookies }) => {
    const adminUser = requireLocalsAdmin(locals)
    const formData = await request.formData()
    const userId = formData.get("user_id")?.toString() ?? ""
    if (!userId) {
      return fail(400, { error: "User ID is required" })
    }
    if (userId === adminUser.id) {
      return fail(403, {
        error: "Super users are not allowed to delete themselves",
      })
    }

    try {
      await withApiAuthHandling(cookies, async () => {
        const client = getServerApiClient(cookies, { authenticated: true })
        await UsersService.deleteUser({
          client,
          path: { user_id: userId },
        })
      })
    } catch (err) {
      return fail(400, {
        error: extractApiErrorDetail(err) || "Failed to delete user",
      })
    }

    return { success: "The user was deleted successfully" }
  },
}
