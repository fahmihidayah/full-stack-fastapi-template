import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { count, desc, eq } from "drizzle-orm"
import { sessions, users } from "@/db/schema"
import { env } from "@/env"
import {
  isEmailConfigured,
  maskEmail,
  sendNewAccountEmail,
} from "@/features/email/service"
import {
  createUserInputSchema,
  deleteUserInputSchema,
  readUsersInputSchema,
  updatePasswordMeInputSchema,
  updateUserInputSchema,
  updateUserMeInputSchema,
} from "@/features/user/schemas"
import { auth } from "@/lib/auth"
import { adminMiddleware, authMiddleware } from "@/lib/auth-middleware"
import {
  toUserPublic,
  type UserPublic,
  type UsersPublic,
} from "@/lib/auth-session"
import { db } from "@/lib/database"
import { getServerErrorMessage } from "@/lib/errors"

export const getUsersFn = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(readUsersInputSchema)
  .handler(async ({ data }): Promise<UsersPublic> => {
    const skip = data?.skip ?? 0
    const limit = data?.limit ?? 100

    const [rows, totalRows] = await Promise.all([
      db
        .select()
        .from(users)
        .orderBy(desc(users.createdAt))
        .offset(skip)
        .limit(limit),
      db.select({ value: count() }).from(users),
    ])

    return {
      data: rows.map(toUserPublic),
      count: Number(totalRows[0]?.value ?? 0),
    }
  })

export const createUserFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(createUserInputSchema)
  .handler(async ({ data }): Promise<UserPublic> => {
    const headers = getRequestHeaders()

    const email = data.email.trim().toLowerCase()
    const existing = await db.query.users.findFirst({
      where: { email },
    })
    if (existing) {
      throw new Error("The user with this email already exists in the system.")
    }

    const name = data.full_name?.trim() || email.split("@")[0] || "User"
    const role = data.is_superuser ? "admin" : "user"
    const banned = data.is_active === false

    try {
      const created = await auth.api.createUser({
        body: {
          email,
          password: data.password,
          name,
          role,
        },
        headers,
      })

      const [updated] = await db
        .update(users)
        .set({
          emailVerified: true,
          banned,
          updatedAt: new Date(),
        })
        .where(eq(users.id, created.user.id))
        .returning()

      if (isEmailConfigured()) {
        sendNewAccountEmail({
          emailTo: email,
          username: email,
          password: data.password,
        }).catch((err) => {
          console.error(
            `[email] Failed to send new account email to ${maskEmail(email)}:`,
            err,
          )
        })
      }

      if (!updated) {
        throw new Error("Failed to create user")
      }

      return toUserPublic(updated)
    } catch (err) {
      throw new Error(getServerErrorMessage(err, "Failed to create user"))
    }
  })

export const updateUserFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(updateUserInputSchema)
  .handler(async ({ data }): Promise<UserPublic> => {
    const headers = getRequestHeaders()

    const existing = await db.query.users.findFirst({
      where: { id: data.user_id },
    })
    if (!existing) {
      throw new Error("The user with this id does not exist in the system")
    }

    const nextEmail = data.body.email?.trim().toLowerCase()
    if (nextEmail && nextEmail !== existing.email) {
      const conflict = await db.query.users.findFirst({
        where: { email: nextEmail },
      })
      if (conflict && conflict.id !== existing.id) {
        throw new Error("User with this email already exists")
      }
    }

    if (data.body.password) {
      try {
        await auth.api.setUserPassword({
          body: {
            userId: data.user_id,
            newPassword: data.body.password,
          },
          headers,
        })
      } catch (err) {
        throw new Error(
          getServerErrorMessage(err, "Failed to update user password"),
        )
      }
    }

    const updateValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    }

    if (nextEmail !== undefined && nextEmail !== null) {
      updateValues.email = nextEmail
    }
    if (data.body.full_name !== undefined && data.body.full_name !== null) {
      updateValues.name = data.body.full_name.trim()
    }
    if (data.body.is_superuser !== undefined) {
      updateValues.role = data.body.is_superuser ? "admin" : "user"
    }
    if (data.body.is_active !== undefined) {
      updateValues.banned = !data.body.is_active
    }

    const [updated] = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, data.user_id))
      .returning()

    // Revoke all active sessions when an admin deactivates/bans a user
    if (data.body.is_active === false) {
      await db.delete(sessions).where(eq(sessions.userId, data.user_id))
    }

    if (!updated) {
      throw new Error("Failed to update user")
    }

    return toUserPublic(updated)
  })

export const deleteUserFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(deleteUserInputSchema)
  .handler(async ({ data, context }) => {
    const { session } = context
    if (data.user_id === session.user.id) {
      throw new Error("Super users are not allowed to delete themselves")
    }

    const existing = await db.query.users.findFirst({
      where: { id: data.user_id },
    })
    if (!existing) {
      throw new Error("User not found")
    }

    await db.delete(users).where(eq(users.id, data.user_id))
    return { message: "User deleted successfully" }
  })

export const updateUserMeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(updateUserMeInputSchema)
  .handler(async ({ data, context }): Promise<UserPublic> => {
    const { session } = context

    const nextEmail = data.email?.trim().toLowerCase()
    const emailChanged = Boolean(nextEmail && nextEmail !== session.user.email)
    if (emailChanged && nextEmail) {
      const conflict = await db.query.users.findFirst({
        where: { email: nextEmail },
      })
      if (conflict && conflict.id !== session.user.id) {
        throw new Error("User with this email already exists")
      }
    }

    const updateValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (data.full_name !== undefined && data.full_name !== null) {
      updateValues.name = data.full_name.trim()
    }
    if (nextEmail !== undefined && nextEmail !== null) {
      updateValues.email = nextEmail
      if (emailChanged && env.REQUIRE_EMAIL_VERIFICATION) {
        updateValues.emailVerified = false
      }
    }

    const [updated] = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, session.user.id))
      .returning()

    if (!updated) {
      throw new Error("User not found")
    }

    return toUserPublic(updated)
  })

export const updatePasswordMeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(updatePasswordMeInputSchema)
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()

    if (data.current_password === data.new_password) {
      throw new Error("New password cannot be the same as the current one")
    }

    try {
      await auth.api.changePassword({
        body: {
          currentPassword: data.current_password,
          newPassword: data.new_password,
          revokeOtherSessions: true,
        },
        headers,
      })
      return { message: "Password updated successfully" }
    } catch (err) {
      throw new Error(getServerErrorMessage(err, "Incorrect password"))
    }
  })

export const deleteUserMeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { session } = context
    const headers = getRequestHeaders()

    if (session.user.role === "admin") {
      throw new Error("Super users are not allowed to delete themselves")
    }

    await auth.api.signOut({ headers }).catch(() => {})
    await db.delete(users).where(eq(users.id, session.user.id))
    return { message: "User deleted successfully" }
  })
