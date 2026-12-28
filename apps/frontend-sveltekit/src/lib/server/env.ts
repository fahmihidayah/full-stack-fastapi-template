import "dotenv/config"
import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    API_URL: z.string().url().default("http://localhost:8000"),
    VITE_API_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal(""))
      .transform((val) => val || undefined),
    PROJECT_NAME: z.string().default("Full Stack FastAPI Project"),
  },
  runtimeEnv: process.env,
  skipValidation: process.env.NODE_ENV === "test",
})
