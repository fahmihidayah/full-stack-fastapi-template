import 'dotenv/config'
import { createEnv } from '@t3-oss/env-core'
import { z } from 'zod'

const booleanString = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => value === 'true')
  .pipe(z.boolean())

const portNumber = z.coerce.number().int().min(1).max(65535)

export const env = createEnv({
  clientPrefix: 'PUBLIC_',

  server: {
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: portNumber.default(3002),

    // FastAPI Backend URL (SSR server-to-server)
    API_URL: z.string().url().default('http://localhost:8000'),

    // Public URL used for browser-accessible media URLs if different from API_URL
    API_PUBLIC_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal(''))
      .transform((val) => val || undefined),

    // Analytics (Optional)
    GTM_CONTAINER_ID: z
      .string()
      .regex(/^GTM-[A-Z0-9]+$/, 'Must be a valid GTM container ID (GTM-XXXXXXX)')
      .optional()
      .or(z.literal(''))
      .transform((val) => val || undefined),

    // Privacy & Consent
    CONSENT_BANNER_ENABLED: booleanString.default(true),

    // SEO & Indexing
    ALLOW_INDEXING: booleanString.default(false),
  },

  client: {},

  runtimeEnv: process.env,

  skipValidation: process.env.NODE_ENV === 'test',

  onValidationError: (error) => {
    console.error('❌ Invalid environment variables:')
    console.error(error)
    throw new Error('Invalid environment variables')
  },
})
