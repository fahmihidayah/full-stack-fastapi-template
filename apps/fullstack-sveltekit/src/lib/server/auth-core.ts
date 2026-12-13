import { betterAuth, type BetterAuthPlugin } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { admin } from "better-auth/plugins"
import * as schema from "./db/schema/index"
import { db } from "./database"
import {
  isEmailConfigured,
  sendResetPasswordEmail,
  sendVerificationEmail,
} from "./email/service"
import { env } from "./env"

export function createBetterAuth(extraPlugins: BetterAuthPlugin[] = []) {
  const emailEnabled = isEmailConfigured()
  const resetPasswordTokenExpiresInSeconds =
    env.EMAIL_RESET_TOKEN_EXPIRE_HOURS * 60 * 60

  return betterAuth({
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
      env.GOOGLE_AUTH_ENABLED &&
      env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : undefined,
    plugins: [admin(), ...extraPlugins],
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
  })
}
