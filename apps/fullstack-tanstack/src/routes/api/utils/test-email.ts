import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"
import { maskEmail, sendTestEmail } from "@/features/email/service"
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_PRESETS,
} from "@/features/security/rate-limit"
import { auth } from "@/lib/auth"

const testEmailSchema = z.object({
  email_to: z.email(),
})

export const Route = createFileRoute("/api/utils/test-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user || session.user.banned) {
          return Response.json({ detail: "Not authenticated" }, { status: 401 })
        }
        if (session.user.role !== "admin") {
          return Response.json(
            { detail: "The user doesn't have enough privileges" },
            { status: 403 },
          )
        }

        const rateLimit = checkRateLimit({
          key: `test-email:${session.user.id}:${getClientIp(request.headers)}`,
          ...RATE_LIMIT_PRESETS.testEmail,
        })
        if (!rateLimit.allowed) {
          return Response.json(
            { detail: "Too many requests. Please try again later." },
            {
              status: 429,
              headers: {
                "Retry-After": String(rateLimit.retryAfterSeconds),
              },
            },
          )
        }

        const url = new URL(request.url)
        let emailTo = url.searchParams.get("email_to")
        if (!emailTo) {
          const body = await request.json().catch(() => null)
          const parsed = testEmailSchema.safeParse(body)
          if (!parsed.success) {
            return Response.json(
              { detail: "Valid email_to is required" },
              { status: 422 },
            )
          }
          emailTo = parsed.data.email_to
        } else {
          const parsed = testEmailSchema.safeParse({ email_to: emailTo })
          if (!parsed.success) {
            return Response.json(
              { detail: "Valid email_to is required" },
              { status: 422 },
            )
          }
          emailTo = parsed.data.email_to
        }

        try {
          await sendTestEmail(emailTo)
          return Response.json({ message: "Test email sent" }, { status: 201 })
        } catch (err) {
          console.error(
            `[email] Failed to send test email to ${maskEmail(emailTo)}:`,
            err,
          )
          return Response.json(
            { detail: "Failed to send test email" },
            { status: 500 },
          )
        }
      },
    },
  },
})
