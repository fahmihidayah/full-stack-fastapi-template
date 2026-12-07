import { createServerFn } from "@tanstack/react-start"
import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm"
import { z } from "zod"
import { categories, media, posts, users } from "@/db/schema"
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
import {
  buildExcerpt,
  extractText,
  readingTimeMinutes,
  slugify,
  validateContent,
} from "@/features/posts/content"
import type {
  CategoriesPublic,
  CategoryPublic,
  PostPublic,
  PostStatus,
  PostSummary,
  PostsPublic,
} from "@/features/posts/types"
import { requireAdminSession, requireSession } from "@/lib/auth-session"
import { db } from "@/lib/database"

const postStatusSchema = z.enum(["draft", "published"])

const readPostsInputSchema = z
  .object({
    categoryId: z.string().optional(),
    status: postStatusSchema.optional(),
    authorId: z.string().optional(),
    q: z.string().optional(),
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

const postIdInputSchema = z.object({
  id: z.string().min(1),
})

const createPostInputSchema = z.object({
  title: z.string().min(1).max(255),
  content: z.string().min(1),
  status: postStatusSchema.optional(),
  category_id: z.string().nullable().optional(),
})

const updatePostInputSchema = z.object({
  id: z.string().min(1),
  body: z.object({
    title: z.string().min(1).max(255).nullable().optional(),
    content: z.string().min(1).nullable().optional(),
    status: postStatusSchema.nullable().optional(),
    category_id: z.string().nullable().optional(),
  }),
})

const readCategoriesInputSchema = z
  .object({
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

const createCategoryInputSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(100).nullable().optional(),
  description: z.string().max(255).nullable().optional(),
})

const updateCategoryInputSchema = z.object({
  id: z.string().min(1),
  body: z.object({
    name: z.string().min(1).max(100).nullable().optional(),
    slug: z.string().min(1).max(100).nullable().optional(),
    description: z.string().max(255).nullable().optional(),
  }),
})

const categoryIdInputSchema = z.object({
  id: z.string().min(1),
})

const readMediaInputSchema = z
  .object({
    skip: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional()

const mediaIdInputSchema = z.object({
  id: z.string().min(1),
})

function mapCategory(row: typeof categories.$inferSelect): CategoryPublic {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    created_at: row.createdAt ? row.createdAt.toISOString() : null,
  }
}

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

function mapPostRow(row: {
  post: typeof posts.$inferSelect
  author: { id: string; name: string; email: string }
  category: { id: string; name: string; slug: string } | null
}): PostSummary {
  return {
    id: row.post.id,
    title: row.post.title,
    excerpt: row.post.excerpt ?? null,
    reading_time: row.post.readingTime,
    status: row.post.status as PostStatus,
    category_id: row.post.categoryId ?? null,
    author_id: row.post.authorId,
    created_at: row.post.createdAt ? row.post.createdAt.toISOString() : null,
    updated_at: row.post.updatedAt ? row.post.updatedAt.toISOString() : null,
    published_at: row.post.publishedAt
      ? row.post.publishedAt.toISOString()
      : null,
    author: {
      id: row.author.id,
      name: row.author.name || row.author.email,
    },
    category: row.category
      ? {
          id: row.category.id,
          name: row.category.name,
          slug: row.category.slug,
        }
      : null,
  }
}

async function fetchPostWithRelations(id: string): Promise<PostPublic | null> {
  const rows = await db
    .select({
      post: posts,
      author: {
        id: users.id,
        name: users.name,
        email: users.email,
      },
      category: {
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
      },
    })
    .from(posts)
    .innerJoin(users, eq(posts.authorId, users.id))
    .leftJoin(categories, eq(posts.categoryId, categories.id))
    .where(eq(posts.id, id))
    .limit(1)

  const row = rows[0]
  if (!row) return null

  return {
    ...mapPostRow(row),
    content: row.post.content,
  }
}

export const getPostsFn = createServerFn({ method: "GET" })
  .validator(readPostsInputSchema)
  .handler(async ({ data }): Promise<PostsPublic> => {
    const session = await requireSession()
    const isAdmin = session.user.role === "admin"
    const skip = data?.skip ?? 0
    const limit = data?.limit ?? 10

    const conditions: SQL[] = []
    if (!isAdmin) {
      const visibility = or(
        eq(posts.status, "published"),
        eq(posts.authorId, session.user.id),
      )
      if (visibility) conditions.push(visibility)
    }

    if (data?.categoryId) {
      conditions.push(eq(posts.categoryId, data.categoryId))
    }
    if (data?.status) {
      conditions.push(eq(posts.status, data.status))
    }
    if (data?.authorId) {
      conditions.push(eq(posts.authorId, data.authorId))
    }
    if (data?.q?.trim()) {
      const pattern = `%${data.q.trim()}%`
      const searchCond = or(
        ilike(posts.title, pattern),
        ilike(posts.excerpt, pattern),
      )
      if (searchCond) conditions.push(searchCond)
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined

    const [rows, totalRows] = await Promise.all([
      db
        .select({
          post: posts,
          author: {
            id: users.id,
            name: users.name,
            email: users.email,
          },
          category: {
            id: categories.id,
            name: categories.name,
            slug: categories.slug,
          },
        })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .leftJoin(categories, eq(posts.categoryId, categories.id))
        .where(whereClause)
        .orderBy(desc(posts.createdAt))
        .offset(skip)
        .limit(limit),
      db.select({ value: count() }).from(posts).where(whereClause),
    ])

    return {
      data: rows.map(mapPostRow),
      count: Number(totalRows[0]?.value ?? 0),
    }
  })

export const getPostFn = createServerFn({ method: "GET" })
  .validator(postIdInputSchema)
  .handler(async ({ data }): Promise<PostPublic> => {
    const session = await requireSession()
    const post = await fetchPostWithRelations(data.id)
    if (!post) {
      throw new Error("Post not found")
    }
    if (
      post.status !== "published" &&
      post.author_id !== session.user.id &&
      session.user.role !== "admin"
    ) {
      throw new Error("Not enough permissions")
    }
    return post
  })

export const createPostFn = createServerFn({ method: "POST" })
  .validator(createPostInputSchema)
  .handler(async ({ data }): Promise<PostPublic> => {
    const session = await requireSession()
    const title = data.title.trim()
    if (!title) {
      throw new Error("Title must not be blank")
    }
    const content = validateContent(data.content)
    const plainText = extractText(content)
    const excerpt = buildExcerpt(plainText)
    const readingTime = readingTimeMinutes(plainText)
    const status: PostStatus = data.status ?? "draft"

    if (data.category_id) {
      const cat = await db.query.categories.findFirst({
        where: { id: data.category_id },
      })
      if (!cat) {
        throw new Error("Category not found")
      }
    }

    const now = new Date()
    const id = crypto.randomUUID()

    await db.insert(posts).values({
      id,
      title,
      content,
      excerpt,
      readingTime,
      status,
      categoryId: data.category_id ?? null,
      authorId: session.user.id,
      createdAt: now,
      updatedAt: now,
      publishedAt: status === "published" ? now : null,
    })

    const created = await fetchPostWithRelations(id)
    if (!created) {
      throw new Error("Failed to load created post")
    }
    return created
  })

export const updatePostFn = createServerFn({ method: "POST" })
  .validator(updatePostInputSchema)
  .handler(async ({ data }): Promise<PostPublic> => {
    const session = await requireSession()
    const existing = await db.query.posts.findFirst({
      where: { id: data.id },
    })
    if (!existing) {
      throw new Error("Post not found")
    }
    if (
      existing.authorId !== session.user.id &&
      session.user.role !== "admin"
    ) {
      throw new Error("Not enough permissions")
    }

    const updateValues: Partial<typeof posts.$inferInsert> = {
      updatedAt: new Date(),
    }

    if (data.body.title !== undefined && data.body.title !== null) {
      const trimmed = data.body.title.trim()
      if (!trimmed) throw new Error("Title must not be blank")
      updateValues.title = trimmed
    }

    if (data.body.content !== undefined && data.body.content !== null) {
      const validated = validateContent(data.body.content)
      const plainText = extractText(validated)
      updateValues.content = validated
      updateValues.excerpt = buildExcerpt(plainText)
      updateValues.readingTime = readingTimeMinutes(plainText)
    }

    if (data.body.category_id !== undefined) {
      if (data.body.category_id !== null) {
        const cat = await db.query.categories.findFirst({
          where: { id: data.body.category_id },
        })
        if (!cat) throw new Error("Category not found")
      }
      updateValues.categoryId = data.body.category_id
    }

    if (data.body.status !== undefined && data.body.status !== null) {
      updateValues.status = data.body.status
      if (data.body.status === "published" && !existing.publishedAt) {
        updateValues.publishedAt = new Date()
      }
    }

    await db.update(posts).set(updateValues).where(eq(posts.id, data.id))

    const updated = await fetchPostWithRelations(data.id)
    if (!updated) {
      throw new Error("Post not found")
    }
    return updated
  })

export const deletePostFn = createServerFn({ method: "POST" })
  .validator(postIdInputSchema)
  .handler(async ({ data }) => {
    const session = await requireSession()
    const existing = await db.query.posts.findFirst({
      where: { id: data.id },
    })
    if (!existing) {
      throw new Error("Post not found")
    }
    if (
      existing.authorId !== session.user.id &&
      session.user.role !== "admin"
    ) {
      throw new Error("Not enough permissions")
    }

    await db.delete(posts).where(eq(posts.id, data.id))
    return { message: "Post deleted successfully" }
  })

export const getCategoriesFn = createServerFn({ method: "GET" })
  .validator(readCategoriesInputSchema)
  .handler(async ({ data }): Promise<CategoriesPublic> => {
    await requireSession()
    const skip = data?.skip ?? 0
    const limit = data?.limit ?? 100

    const [rows, totalRows] = await Promise.all([
      db
        .select()
        .from(categories)
        .orderBy(categories.name)
        .offset(skip)
        .limit(limit),
      db.select({ value: count() }).from(categories),
    ])

    return {
      data: rows.map(mapCategory),
      count: Number(totalRows[0]?.value ?? 0),
    }
  })

export const createCategoryFn = createServerFn({ method: "POST" })
  .validator(createCategoryInputSchema)
  .handler(async ({ data }): Promise<CategoryPublic> => {
    await requireAdminSession()
    const name = data.name.trim()
    if (!name) throw new Error("Category name must not be blank")
    const slug = slugify(data.slug || name)
    if (!slug)
      throw new Error("Category slug must contain alphanumeric characters")

    const [created] = await db
      .insert(categories)
      .values({
        id: crypto.randomUUID(),
        name,
        slug,
        description: data.description?.trim() || null,
      })
      .returning()

    if (!created) throw new Error("Failed to create category")
    return mapCategory(created)
  })

export const updateCategoryFn = createServerFn({ method: "POST" })
  .validator(updateCategoryInputSchema)
  .handler(async ({ data }): Promise<CategoryPublic> => {
    await requireAdminSession()
    const existing = await db.query.categories.findFirst({
      where: { id: data.id },
    })
    if (!existing) throw new Error("Category not found")

    const updateValues: Partial<typeof categories.$inferInsert> = {}
    if (data.body.name !== undefined && data.body.name !== null) {
      const name = data.body.name.trim()
      if (!name) throw new Error("Category name must not be blank")
      updateValues.name = name
    }
    if (data.body.slug !== undefined && data.body.slug !== null) {
      const slug = slugify(data.body.slug)
      if (!slug)
        throw new Error("Category slug must contain alphanumeric characters")
      updateValues.slug = slug
    }
    if (data.body.description !== undefined) {
      updateValues.description = data.body.description?.trim() || null
    }

    const [updated] = await db
      .update(categories)
      .set(updateValues)
      .where(eq(categories.id, data.id))
      .returning()

    if (!updated) throw new Error("Category not found")
    return mapCategory(updated)
  })

export const deleteCategoryFn = createServerFn({ method: "POST" })
  .validator(categoryIdInputSchema)
  .handler(async ({ data }) => {
    await requireAdminSession()
    const existing = await db.query.categories.findFirst({
      where: { id: data.id },
    })
    if (!existing) throw new Error("Category not found")

    await db.delete(categories).where(eq(categories.id, data.id))
    return { message: "Category deleted successfully" }
  })

export const uploadMediaFn = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) {
      throw new Error("Expected FormData")
    }
    return data
  })
  .handler(async ({ data }): Promise<MediaPublic> => {
    const session = await requireSession()
    const file = data.get("file")
    if (!(file instanceof File)) {
      throw new Error("File is required")
    }

    const maxBytes = env.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024
    if (file.size > maxBytes) {
      throw new Error(
        `File exceeds maximum allowed size of ${env.MEDIA_MAX_FILE_SIZE_MB}MB`,
      )
    }

    const altTextRaw = data.get("alt_text")
    const altText =
      typeof altTextRaw === "string" && altTextRaw.trim().length > 0
        ? altTextRaw.trim().slice(0, 255)
        : null

    const originalFilename = sanitizeFilename(file.name || "upload")
    const storageKey = buildStorageKey(originalFilename)
    const buffer = new Uint8Array(await file.arrayBuffer())

    await saveMediaFile(storageKey, buffer)

    const id = crypto.randomUUID()
    const [created] = await db
      .insert(media)
      .values({
        id,
        filename: originalFilename,
        originalFilename,
        contentType: file.type || "application/octet-stream",
        size: file.size,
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
  .validator(readMediaInputSchema)
  .handler(async ({ data }): Promise<MediaListPublic> => {
    const session = await requireSession()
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
  .validator(mediaIdInputSchema)
  .handler(async ({ data }) => {
    const session = await requireSession()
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
