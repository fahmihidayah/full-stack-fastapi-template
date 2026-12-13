import { db } from "#lib/server/database"
import { readMediaFile } from "#lib/server/media/storage"
import type { RequestHandler } from "./$types"

export const GET: RequestHandler = async ({ params }) => {
  const record = await db.query.media.findFirst({
    where: { id: params.id },
  })
  if (!record) {
    return new Response("Not Found", { status: 404 })
  }

  try {
    const fileBuffer = await readMediaFile(record.storageKey)
    return new Response(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": record.contentType,
        "Content-Length": String(fileBuffer.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Disposition": `inline; filename="${record.filename.replace(/"/g, "")}"`,
      },
    })
  } catch {
    return new Response("File not found on storage", { status: 404 })
  }
}
