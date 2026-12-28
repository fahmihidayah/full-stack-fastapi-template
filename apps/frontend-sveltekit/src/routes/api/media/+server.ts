import { json } from "@sveltejs/kit"
import { MediaService } from "#lib/client"
import {
  extractApiErrorDetail,
  getApiErrorStatus,
  getServerApiClient,
  resolveServerMediaUrl,
} from "#lib/server/api-client"
import type { RequestHandler } from "./$types"

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
  if (!locals.user) {
    return json({ message: "Unauthorized" }, { status: 401 })
  }

  const formData = await request.formData()
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) {
    return json({ message: "File is required" }, { status: 400 })
  }

  const altTextRaw = formData.get("alt_text")?.toString().trim()
  const altText =
    altTextRaw && altTextRaw.length > 0
      ? altTextRaw.slice(0, 255)
      : file.name.replace(/\.[^.]+$/, "").slice(0, 255) || undefined

  try {
    const client = getServerApiClient(cookies, { authenticated: true })
    const response = await MediaService.uploadMedia({
      client,
      body: {
        file,
        alt_text: altText,
      },
    })
    const uploaded = response.data
    return json({
      id: uploaded.id,
      url: resolveServerMediaUrl(uploaded.url),
      altText: uploaded.alt_text ?? altText ?? "",
      width: uploaded.width ?? null,
      height: uploaded.height ?? null,
    })
  } catch (err) {
    return json(
      { message: extractApiErrorDetail(err) || "Image upload failed" },
      { status: getApiErrorStatus(err) ?? 400 },
    )
  }
}
