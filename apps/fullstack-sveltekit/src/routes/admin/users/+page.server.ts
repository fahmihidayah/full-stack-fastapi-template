import { fail } from "@sveltejs/kit"
import { count, desc, eq } from "drizzle-orm"
import {
  createUserInputSchema,
  updateUserInputSchema,
} from "#lib/features/user/schemas"
import { auth } from "#lib/server/auth"
import { requireLocalsAdmin, toUserPublic } from "#lib/server/auth-session"
import { db } from "#lib/server/database"
import { users } from "#lib/server/db/schema/index"
import { isEmailConfigured, sendNewAccountEmail } from "#lib/server/email/service"
import type { Actions, PageServerLoad } from "./$types"

export const load: PageServerLoad = async ({ locals, url }) => {
  const currentUser = requireLocalsAdmin(locals)
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1)
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("size")) || 10))
  const skip = (page - 1) * pageSize

  const [{ total }] = await db.select({ total: count() }).from(users)
  const rows = await db
    .select()
    .from(users)
    .orderBy(desc(users.createdAt))
    .offset(skip)
    .limit(pageSize)

  return {
    currentUser,
    users: rows.map(toUserPublic),
    total,
    page,
    pageSize,
  }
}

export const actions: Actions = {
  create: async ({ request, locals }) => {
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

    const email = parsed.data.email.trim().toLowerCase()
    const existing = await db.query.users.findFirst({ where: { email } })
    if (existing) {
      return fail(400, { error: "User with this email already exists" })
    }

    try {
      const created = await auth.api.signUpEmail({
        body: {
          email,
          password: parsed.data.password,
          name: parsed.data.full_name?.trim() || email.split("@")[0] || "User",
        },
      })

      await db
        .update(users)
        .set({
          role: parsed.data.is_superuser ? "admin" : "user",
          banned: parsed.data.is_active === false,
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, created.user.id))

      if (isEmailConfigured()) {
        sendNewAccountEmail({
          emailTo: email,
          username: email,
          password: parsed.data.password,
        }).catch(() => {})
      }
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : "Failed to create user",
      })
    }

    return { success: "User created successfully" }
  },

  update: async ({ request, locals }) => {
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

    const updates: Partial<typeof users.$inferInsert> = {
      role: parsed.data.is_superuser ? "admin" : "user",
      banned: parsed.data.is_active === false,
      updatedAt: new Date(),
    }
    if (parsed.data.full_name !== null && parsed.data.full_name !== undefined) {
      updates.name = parsed.data.full_name.trim()
    }
    if (parsed.data.email) {
      updates.email = parsed.data.email.trim().toLowerCase()
    }

    await db.update(users).set(updates).where(eq(users.id, parsed.data.user_id))
    return { success: "User updated successfully" }
  },

  delete: async ({ request, locals }) => {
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
    await db.delete(users).where(eq(users.id, userId))
    return { success: "The user was deleted successfully" }
  },
}
