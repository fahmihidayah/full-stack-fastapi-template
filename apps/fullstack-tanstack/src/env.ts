import "dotenv/config"
import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

const booleanString = z
  .enum(["true", "false", "True", "False", "1", "0"])
  .optional()
  .transform((value) => value === "true" || value === "True" || value === "1")
  .pipe(z.boolean())

const optionalString = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined))

const portNumber = z.coerce.number().int().min(1).max(65535)

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PROJECT_NAME: z.string().min(1).default("Full Stack TanStack Project"),

    // Database
    DATABASE_URL: z.string().url(),

    // Better Auth
    BETTER_AUTH_SECRET: z.string().min(16),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),

    // Optional: Google OAuth
    GOOGLE_AUTH_ENABLED: booleanString.default(false),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,

    // Admin bootstrap / seeding
    FIRST_SUPERUSER: z.string().email().default("admin@example.com"),
    FIRST_SUPERUSER_PASSWORD: z.string().min(8).default("changethis"),
    FIRST_SUPERUSER_NAME: z.string().min(1).default("Admin"),

    // Email (SMTP - aligned with backend API)
    SMTP_HOST: optionalString,
    SMTP_PORT: portNumber.default(1025),
    SMTP_TLS: booleanString.default(false),
    SMTP_SSL: booleanString.default(false),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    EMAILS_FROM_EMAIL: z
      .string()
      .email()
      .optional()
      .or(z.literal(""))
      .transform((val) => val || undefined),
    EMAILS_FROM_NAME: optionalString,
    EMAIL_RESET_TOKEN_EXPIRE_HOURS: z.coerce
      .number()
      .int()
      .positive()
      .default(48),
    REQUIRE_EMAIL_VERIFICATION: booleanString.default(false),

    // Media storage (local filesystem)
    MEDIA_LOCAL_DIR: z.string().min(1).default("./uploads"),
    MEDIA_LOCAL_BASE_URL: optionalString,
    MEDIA_MAX_FILE_SIZE_MB: z.coerce.number().int().positive().default(20),
  },
  clientPrefix: "VITE_",
  client: {},
  runtimeEnv: process.env,
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
})

export function validateGoogleAuthEnv(config: {
  GOOGLE_AUTH_ENABLED: boolean
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}): void {
  if (config.GOOGLE_AUTH_ENABLED) {
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
      throw new Error(
        "Invalid environment: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required when GOOGLE_AUTH_ENABLED=true",
      )
    }
  }
}

if (process.env.SKIP_ENV_VALIDATION !== "true") {
  validateGoogleAuthEnv(env)
}
