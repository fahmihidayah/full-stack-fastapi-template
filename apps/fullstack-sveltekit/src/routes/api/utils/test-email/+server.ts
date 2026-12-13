import { json } from "@sveltejs/kit"
import { sendTestEmail } from "#lib/server/email/service"
import type { RequestHandler } from "./$types"

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user?.is_superuser) {
    return json({ message: "Forbidden" }, { status: 403 })
  }
  const url = new URL(request.url)
  const emailTo = url.searchParams.get("email_to")
  if (!emailTo) {
    return json({ message: "email_to query parameter is required" }, { status: 400 })
  }
  await sendTestEmail(emailTo)
  return json({ message: "Test email sent" })
}
