import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { eq } from "drizzle-orm"
import { users } from "@/db/schema"
import { env } from "@/env"
import {
  enforceRateLimit,
  getClientIp,
  RATE_LIMIT_PRESETS,
} from "@/features/security/rate-limit"
import {
  loginInputSchema,
  recoverPasswordInputSchema,
  registerInputSchema,
  resetPasswordInputSchema,
} from "@/features/user/schemas"
import { auth } from "@/lib/auth"
import {
  getOptionalSession,
  toUserPublic,
  type UserPublic,
} from "@/lib/auth-session"
import { db } from "@/lib/database"
import { getServerErrorMessage } from "@/lib/errors"

export const getAuthConfigFn = createServerFn({ method: "GET" }).handler(
  async () => {
    return {
      googleEnabled: Boolean(
        env.GOOGLE_AUTH_ENABLED &&
          env.GOOGLE_CLIENT_ID &&
          env.GOOGLE_CLIENT_SECRET,
      ),
    }
  },
)

export const getCurrentUserFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserPublic | null> => {
    try {
      const session = await getOptionalSession()
      if (!session?.user || session.user.banned) {
        return null
      }
      return toUserPublic({
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role ?? "user",
        banned: Boolean(session.user.banned),
        createdAt: session.user.createdAt,
      })
    } catch {
      return null
    }
  },
)

export const loginFn = createServerFn({ method: "POST" })
  .validator(loginInputSchema)
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    const email = data.username.trim().toLowerCase()

    enforceRateLimit({
      key: `login:${getClientIp(headers)}:${email}`,
      ...RATE_LIMIT_PRESETS.login,
    })

    try {
      await auth.api.signInEmail({
        body: {
          email,
          password: data.password,
        },
        headers,
      })

      return { ok: true as const }
    } catch (err) {
      const msg = getServerErrorMessage(err, "Incorrect email or password")
      const lower = msg.toLowerCase()
      if (lower.includes("invalid email or password")) {
        throw new Error("Incorrect email or password")
      }
      if (lower.includes("banned")) {
        throw new Error("Inactive user")
      }
      throw new Error(msg)
    }
  })

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const headers = getRequestHeaders()
    await auth.api.signOut({ headers })
  } catch {
    // Ignore errors when already signed out
  }
  return { ok: true as const }
})

export const registerUserFn = createServerFn({ method: "POST" })
  .validator(registerInputSchema)
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    enforceRateLimit({
      key: `register:${getClientIp(headers)}`,
      ...RATE_LIMIT_PRESETS.register,
    })

    try {
      const email = data.email.trim().toLowerCase()
      const existing = await db.query.users.findFirst({
        where: { email },
      })
      if (existing) {
        throw new Error("The user with this email already exists in the system")
      }

      const name = data.full_name?.trim() || email.split("@")[0] || "User"
      const created = await auth.api.signUpEmail({
        body: {
          email,
          password: data.password,
          name,
        },
      })

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, created.user.id))
        .limit(1)

      if (!user) {
        throw new Error("Failed to create user")
      }

      return toUserPublic(user)
    } catch (err) {
      throw new Error(getServerErrorMessage(err, "Failed to register user"))
    }
  })

export const recoverPasswordFn = createServerFn({ method: "POST" })
  .validator(recoverPasswordInputSchema)
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    const email = data.email.trim().toLowerCase()

    enforceRateLimit({
      key: `recover-password:${getClientIp(headers)}:${email}`,
      ...RATE_LIMIT_PRESETS.recoverPassword,
    })

    try {
      await auth.api.requestPasswordReset({
        body: {
          email,
          redirectTo: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/reset-password`,
        },
      })
      return { message: "Password recovery email sent" }
    } catch (err) {
      throw new Error(
        getServerErrorMessage(err, "Failed to send password recovery email"),
      )
    }
  })

export const resetPasswordFn = createServerFn({ method: "POST" })
  .validator(resetPasswordInputSchema)
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    enforceRateLimit({
      key: `reset-password:${getClientIp(headers)}`,
      ...RATE_LIMIT_PRESETS.resetPassword,
    })

    try {
      await auth.api.resetPassword({
        body: {
          token: data.token,
          newPassword: data.new_password,
        },
      })
      return { message: "Password updated successfully" }
    } catch (err) {
      throw new Error(
        getServerErrorMessage(err, "Invalid or expired reset token"),
      )
    }
  })
