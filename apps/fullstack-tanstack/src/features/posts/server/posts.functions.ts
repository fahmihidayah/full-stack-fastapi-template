import { createServerFn } from "@tanstack/react-start"
import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm"
import { z } from "zod"
import { categories, posts, users } from "@/db/schema"
import {
  buildExcerpt,
  extractText,
  readingTimeMinutes,
  validateContent,
} from "@/features/posts/content"
import type {
  PostPublic,
  PostStatus,
  PostSummary,
  PostsPublic,
} from "@/features/posts/types"
import { authMiddleware } from "@/lib/auth-middleware"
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

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&")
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
  .middleware([authMiddleware])
  .validator(readPostsInputSchema)
  .handler(async ({ data, context }): Promise<PostsPublic> => {
    const { session } = context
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
      const pattern = `%${escapeLikePattern(data.q.trim())}%`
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
  .middleware([authMiddleware])
  .validator(postIdInputSchema)
  .handler(async ({ data, context }): Promise<PostPublic> => {
    const { session } = context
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
  .middleware([authMiddleware])
  .validator(createPostInputSchema)
  .handler(async ({ data, context }): Promise<PostPublic> => {
    const { session } = context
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
  .middleware([authMiddleware])
  .validator(updatePostInputSchema)
  .handler(async ({ data, context }): Promise<PostPublic> => {
    const { session } = context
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
  .middleware([authMiddleware])
  .validator(postIdInputSchema)
  .handler(async ({ data, context }) => {
    const { session } = context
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
