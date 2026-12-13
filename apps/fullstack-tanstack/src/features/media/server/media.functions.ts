import path from "node:path"
import { createServerFn } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { count, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { media } from "@/db/schema"
import { env } from "@/env"
import {
  buildStorageKey,
  deleteMediaFile,
  getMediaUrl,
  type MediaListPublic,
  type MediaPublic,
  sanitizeFilename,
  saveMediaFile,
} from "@/features/media/storage"
import { validateImageUpload } from "@/features/media/validation"
import {
  enforceRateLimit,
  getClientIp,
  RATE_LIMIT_PRESETS,
} from "@/features/security/rate-limit"
import { authMiddleware } from "@/lib/auth-middleware"
import { db } from "@/lib/database"

const readMediaInputSchema = z
  .object({
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

const mediaIdInputSchema = z.object({
  id: z.string().min(1),
})

function mapMedia(row: typeof media.$inferSelect): MediaPublic {
  return {
    id: row.id,
    filename: row.filename,
    original_filename: row.originalFilename,
    content_type: row.contentType,
    size: row.size,
    storage_backend: row.storageBackend,
    storage_key: row.storageKey,
    width: row.width ?? null,
    height: row.height ?? null,
    alt_text: row.altText ?? null,
    owner_id: row.ownerId,
    created_at: row.createdAt ? row.createdAt.toISOString() : null,
    url: getMediaUrl(row.id),
  }
}

export const uploadMediaFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) {
      throw new Error("Expected FormData")
    }
    return data
  })
  .handler(async ({ data, context }): Promise<MediaPublic> => {
    const { session } = context
    const headers = getRequestHeaders()
    enforceRateLimit({
      key: `upload-media:${session.user.id}:${getClientIp(headers)}`,
      ...RATE_LIMIT_PRESETS.uploadMedia,
    })

    const file = data.get("file")
    if (!(file instanceof File)) {
      throw new Error("File is required")
    }

    const maxBytes = env.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024
    const buffer = new Uint8Array(await file.arrayBuffer())
    const validated = validateImageUpload({
      bytes: buffer,
      claimedMimeType: file.type,
      maxBytes,
    })

    const altTextRaw = data.get("alt_text")
    const altText =
      typeof altTextRaw === "string" && altTextRaw.trim().length > 0
        ? altTextRaw.trim().slice(0, 255)
        : null

    const originalFilename = sanitizeFilename(file.name || "upload")
    const baseWithoutExt =
      path.basename(originalFilename, path.extname(originalFilename)) ||
      "upload"
    const canonicalFilename = `${baseWithoutExt}${validated.extension}`
    const storageKey = buildStorageKey(canonicalFilename)

    await saveMediaFile(storageKey, buffer)

    const id = crypto.randomUUID()
    const [created] = await db
      .insert(media)
      .values({
        id,
        filename: canonicalFilename,
        originalFilename,
        contentType: validated.contentType,
        size: buffer.byteLength,
        storageBackend: "local",
        storageKey,
        altText,
        ownerId: session.user.id,
      })
      .returning()

    if (!created) {
      await deleteMediaFile(storageKey).catch(() => {})
      throw new Error("Failed to store media record")
    }

    return mapMedia(created)
  })

export const getMediaListFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(readMediaInputSchema)
  .handler(async ({ data, context }): Promise<MediaListPublic> => {
    const { session } = context
    const isAdmin = session.user.role === "admin"
    const skip = data?.skip ?? 0
    const limit = data?.limit ?? 100

    const whereClause = isAdmin ? undefined : eq(media.ownerId, session.user.id)

    const [rows, totalRows] = await Promise.all([
      db
        .select()
        .from(media)
        .where(whereClause)
        .orderBy(desc(media.createdAt))
        .offset(skip)
        .limit(limit),
      db.select({ value: count() }).from(media).where(whereClause),
    ])

    return {
      data: rows.map(mapMedia),
      count: Number(totalRows[0]?.value ?? 0),
    }
  })

export const deleteMediaFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(mediaIdInputSchema)
  .handler(async ({ data, context }) => {
    const { session } = context
    const existing = await db.query.media.findFirst({
      where: { id: data.id },
    })
    if (!existing) throw new Error("Media not found")
    if (existing.ownerId !== session.user.id && session.user.role !== "admin") {
      throw new Error("Not enough permissions")
    }

    await db.delete(media).where(eq(media.id, data.id))
    await deleteMediaFile(existing.storageKey).catch(() => {})
    return { message: "Media deleted successfully" }
  })
