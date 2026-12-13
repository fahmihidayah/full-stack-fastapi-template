import { json } from "@sveltejs/kit"
import { db } from "#lib/server/database"
import { media } from "#lib/server/db/schema/index"
import { env } from "#lib/server/env"
import {
  buildStorageKey,
  getMediaUrl,
  sanitizeFilename,
  saveMediaFile,
} from "#lib/server/media/storage"
import type { RequestHandler } from "./$types"

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) {
    return json({ message: "Not authenticated" }, { status: 401 })
  }

  const formData = await request.formData()
  const file = formData.get("file")
  if (!(file instanceof File)) {
    return json({ message: "No file provided" }, { status: 400 })
  }
  if (!file.type.startsWith("image/")) {
    return json({ message: "Only image uploads are supported" }, { status: 400 })
  }

  const maxBytes = env.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024
  if (file.size > maxBytes) {
    return json(
      { message: `File exceeds ${env.MEDIA_MAX_FILE_SIZE_MB}MB limit` },
      { status: 413 },
    )
  }

  const safeName = sanitizeFilename(file.name)
  const storageKey = buildStorageKey(safeName)
  const bytes = new Uint8Array(await file.arrayBuffer())
  await saveMediaFile(storageKey, bytes)

  const id = crypto.randomUUID()
  const altText = formData.get("alt_text")?.toString().trim() || safeName

  await db.insert(media).values({
    id,
    filename: safeName,
    originalFilename: file.name,
    contentType: file.type,
    size: file.size,
    storageBackend: "local",
    storageKey,
    altText,
    ownerId: locals.user.id,
  })

  return json(
    {
      id,
      url: getMediaUrl(id),
      altText,
      filename: safeName,
      contentType: file.type,
      size: file.size,
    },
    { status: 201 },
  )
}
