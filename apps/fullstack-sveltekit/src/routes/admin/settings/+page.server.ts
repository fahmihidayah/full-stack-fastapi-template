import { fail, redirect } from "@sveltejs/kit"
import { eq } from "drizzle-orm"
import {
  updatePasswordMeInputSchema,
  updateUserMeInputSchema,
} from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import { requireLocalsUser } from "#lib/server/auth-session"
import { db } from "#lib/server/database"
import { users } from "#lib/server/db/schema/index"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals }) => {
  const user = requireLocalsUser(locals)
  return { user }
}

export const actions: Actions = {
  updateProfile: async ({ request, locals }) => {
    const user = requireLocalsUser(locals)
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

    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (parsed.data.full_name !== undefined && parsed.data.full_name !== null) {
      updates.name = parsed.data.full_name.trim()
    }
    if (parsed.data.email) {
      const normalized = parsed.data.email.trim().toLowerCase()
      if (normalized !== user.email) {
        const clash = await db.query.users.findFirst({
          where: { email: normalized },
        })
        if (clash && clash.id !== user.id) {
          return fail(400, {
            section: "profile",
            error: "User with this email already exists",
          })
        }
        updates.email = normalized
      }
    }

    await db.update(users).set(updates).where(eq(users.id, user.id))
    return { section: "profile", success: "Profile updated successfully" }
  },

  changePassword: async ({ request, locals }) => {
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
      await auth.api.changePassword({
        body: {
          currentPassword: parsed.data.current_password,
          newPassword: parsed.data.new_password,
          revokeOtherSessions: false,
        },
        headers: request.headers,
      })
    } catch (err) {
      const message =
        (err as { body?: { message?: string }; message?: string })?.body
          ?.message ??
        (err as Error)?.message ??
        "Incorrect current password"
      return fail(400, { section: "password", error: message })
    }

    return { section: "password", success: "Password updated successfully" }
  },

  deleteAccount: async ({ request, locals }) => {
    const user = requireLocalsUser(locals)
    if (user.is_superuser) {
      return fail(403, {
        section: "danger",
        error: "Super users are not allowed to delete themselves",
      })
    }

    await db.delete(users).where(eq(users.id, user.id))
    try {
      await auth.api.signOut({ headers: request.headers })
    } catch {
      // Ignore signout error after deletion
    }
    redirect(303, "/login")
  },
}
