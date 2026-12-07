import { createFileRoute } from "@tanstack/react-router"
import { readMediaFile } from "@/features/media/storage"
import { db } from "@/lib/database"

export const Route = createFileRoute("/api/media/$id/file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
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
      },
    },
  },
})
