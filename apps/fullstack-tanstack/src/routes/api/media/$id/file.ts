import { createFileRoute } from "@tanstack/react-router"
import { and, eq, ilike } from "drizzle-orm"
import { posts } from "@/db/schema"
import { readMediaFile } from "@/features/media/storage"
import { ALLOWED_IMAGE_MIME_TYPES } from "@/features/media/validation"
import { auth } from "@/lib/auth"
import { db } from "@/lib/database"

export const Route = createFileRoute("/api/media/$id/file")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user || session.user.banned) {
          return new Response("Unauthorized", { status: 401 })
        }

        const record = await db.query.media.findFirst({
          where: { id: params.id },
        })
        if (!record) {
          return new Response("Not Found", { status: 404 })
        }

        const isOwnerOrAdmin =
          record.ownerId === session.user.id || session.user.role === "admin"

        if (!isOwnerOrAdmin) {
          const [publishedRef] = await db
            .select({ id: posts.id })
            .from(posts)
            .where(
              and(
                eq(posts.status, "published"),
                ilike(posts.content, `%/api/media/${record.id}/file%`),
              ),
            )
            .limit(1)

          if (!publishedRef) {
            return new Response("Forbidden", { status: 403 })
          }
        }

        const safeContentType = ALLOWED_IMAGE_MIME_TYPES.has(record.contentType)
          ? record.contentType
          : "application/octet-stream"
        const disposition = ALLOWED_IMAGE_MIME_TYPES.has(record.contentType)
          ? "inline"
          : "attachment"

        try {
          const fileBuffer = await readMediaFile(record.storageKey)
          return new Response(new Uint8Array(fileBuffer), {
            status: 200,
            headers: {
              "Content-Type": safeContentType,
              "Content-Length": String(fileBuffer.byteLength),
              "Cache-Control": "private, max-age=3600",
              "X-Content-Type-Options": "nosniff",
              "Content-Security-Policy": "sandbox; default-src 'none'",
              "Content-Disposition": `${disposition}; filename="${record.filename.replace(/["\\\r\n]/g, "")}"`,
            },
          })
        } catch {
          return new Response("File not found on storage", { status: 404 })
        }
      },
    },
  },
})
