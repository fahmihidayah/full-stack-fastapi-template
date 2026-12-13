import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { admin } from "better-auth/plugins"
import { tanstackStartCookies } from "better-auth/tanstack-start"
import * as schema from "@/db/schema"
import { env } from "@/env"
import {
  isEmailConfigured,
  sendResetPasswordEmail,
  sendVerificationEmail,
} from "@/features/email/service"
import { db } from "@/lib/database"

const emailEnabled = isEmailConfigured()
const resetPasswordTokenExpiresInSeconds =
  env.EMAIL_RESET_TOKEN_EXPIRE_HOURS * 60 * 60

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  advanced: {
    useSecureCookies: env.NODE_ENV === "production",
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: emailEnabled && env.REQUIRE_EMAIL_VERIFICATION,
    resetPasswordTokenExpiresIn: resetPasswordTokenExpiresInSeconds,
    sendResetPassword: async ({ user, token }) => {
      if (!emailEnabled) {
        return
      }
      const resetUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`
      await sendResetPasswordEmail({
        emailTo: user.email,
        resetUrl,
      })
    },
  },
  emailVerification:
    emailEnabled && env.REQUIRE_EMAIL_VERIFICATION
      ? {
          autoSignInAfterVerification: true,
          sendOnSignUp: true,
          sendVerificationEmail: async ({ user, url }) => {
            await sendVerificationEmail({
              emailTo: user.email,
              verificationUrl: url,
            })
          },
        }
      : undefined,
  user: {
    deleteUser: {
      enabled: true,
    },
  },
  socialProviders:
    env.GOOGLE_AUTH_ENABLED && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        }
      : undefined,
  plugins: [
    admin(),
    // Must remain the last plugin so TanStack Start server functions forward Set-Cookie headers
    tanstackStartCookies(),
  ],
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.BETTER_AUTH_URL],
})
