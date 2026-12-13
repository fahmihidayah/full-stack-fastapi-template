import {
  buildExcerpt,
  extractText,
  readingTimeMinutes,
  slugify,
  validateContent,
} from "#lib/features/posts/content"
import type {
  CategoriesPublic,
  CategoryPublic,
  PostPublic,
  PostStatus,
  PostsPublic,
  PostSummary,
} from "#lib/features/posts/types"
import type { UserPublic } from "#lib/server/auth-session"
import { db } from "#lib/server/database"
import { categories, posts, users } from "#lib/server/db/schema/index"
import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm"

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null
  return value instanceof Date ? value.toISOString() : value
}

export async function listPosts(
  currentUser: UserPublic | null,
  filters: {
    categoryId?: string
    status?: PostStatus
    authorId?: string
    q?: string
    skip?: number
    limit?: number
  } = {},
): Promise<PostsPublic> {
  const skip = filters.skip ?? 0
  const limit = filters.limit ?? 50
  const conditions: SQL[] = []

  if (!currentUser) {
    conditions.push(eq(posts.status, "published"))
  } else if (filters.status) {
    conditions.push(eq(posts.status, filters.status))
    if (filters.status === "draft" && !currentUser.is_superuser) {
      conditions.push(eq(posts.authorId, currentUser.id))
    }
  } else if (!currentUser.is_superuser) {
    const visibility = or(
      eq(posts.status, "published"),
      eq(posts.authorId, currentUser.id),
    )
    if (visibility) conditions.push(visibility)
  }

  if (filters.categoryId) {
    conditions.push(eq(posts.categoryId, filters.categoryId))
  }
  if (filters.authorId) {
    conditions.push(eq(posts.authorId, filters.authorId))
  }
  if (filters.q?.trim()) {
    const pattern = `%${filters.q.trim()}%`
    const searchCond = or(
      ilike(posts.title, pattern),
      ilike(posts.excerpt, pattern),
    )
    if (searchCond) conditions.push(searchCond)
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined

  const [{ total }] = await db
    .select({ total: count() })
    .from(posts)
    .where(whereClause)

  const rows = await db
    .select({
      post: posts,
      authorId: users.id,
      authorName: users.name,
      authorEmail: users.email,
      catId: categories.id,
      catName: categories.name,
      catSlug: categories.slug,
    })
    .from(posts)
    .innerJoin(users, eq(posts.authorId, users.id))
    .leftJoin(categories, eq(posts.categoryId, categories.id))
    .where(whereClause)
    .orderBy(desc(posts.updatedAt), desc(posts.createdAt))
    .offset(skip)
    .limit(limit)

  const data: PostSummary[] = rows.map((row) => ({
    id: row.post.id,
    title: row.post.title,
    excerpt: row.post.excerpt,
    reading_time: row.post.readingTime,
    status: row.post.status,
    category_id: row.post.categoryId,
    author_id: row.post.authorId,
    created_at: toIso(row.post.createdAt),
    updated_at: toIso(row.post.updatedAt),
    published_at: toIso(row.post.publishedAt),
    author: {
      id: row.authorId,
      name: row.authorName || row.authorEmail,
    },
    category: row.catId
      ? {
          id: row.catId,
          name: row.catName ?? "",
          slug: row.catSlug ?? "",
        }
      : null,
  }))

  return { data, count: total }
}

export async function getPostById(
  postId: string,
  currentUser: UserPublic | null,
): Promise<PostPublic | null> {
  const rows = await db
    .select({
      post: posts,
      authorId: users.id,
      authorName: users.name,
      authorEmail: users.email,
      catId: categories.id,
      catName: categories.name,
      catSlug: categories.slug,
    })
    .from(posts)
    .innerJoin(users, eq(posts.authorId, users.id))
    .leftJoin(categories, eq(posts.categoryId, categories.id))
    .where(eq(posts.id, postId))
    .limit(1)

  const row = rows[0]
  if (!row) return null

  if (
    row.post.status === "draft" &&
    (!currentUser ||
      (!currentUser.is_superuser && row.post.authorId !== currentUser.id))
  ) {
    return null
  }

  return {
    id: row.post.id,
    title: row.post.title,
    content: row.post.content,
    excerpt: row.post.excerpt,
    reading_time: row.post.readingTime,
    status: row.post.status,
    category_id: row.post.categoryId,
    author_id: row.post.authorId,
    created_at: toIso(row.post.createdAt),
    updated_at: toIso(row.post.updatedAt),
    published_at: toIso(row.post.publishedAt),
    author: {
      id: row.authorId,
      name: row.authorName || row.authorEmail,
    },
    category: row.catId
      ? {
          id: row.catId,
          name: row.catName ?? "",
          slug: row.catSlug ?? "",
        }
      : null,
  }
}

export async function createPostRecord(
  author: UserPublic,
  input: {
    title: string
    content: string
    status?: PostStatus
    category_id?: string | null
  },
): Promise<PostPublic> {
  const validatedContent = validateContent(input.content)
  const plainText = extractText(validatedContent)
  const excerpt = buildExcerpt(plainText)
  const readingTime = readingTimeMinutes(plainText)
  const status: PostStatus = input.status ?? "draft"
  const now = new Date()
  const id = crypto.randomUUID()

  await db.insert(posts).values({
    id,
    title: input.title.trim(),
    content: validatedContent,
    excerpt,
    readingTime,
    status,
    categoryId: input.category_id || null,
    authorId: author.id,
    createdAt: now,
    updatedAt: now,
    publishedAt: status === "published" ? now : null,
  })

  const created = await getPostById(id, author)
  if (!created) {
    throw new Error("Failed to load created post")
  }
  return created
}

export async function updatePostRecord(
  postId: string,
  actor: UserPublic,
  input: {
    title?: string | null
    content?: string | null
    status?: PostStatus | null
    category_id?: string | null
  },
): Promise<PostPublic> {
  const existing = await db.query.posts.findFirst({
    where: { id: postId },
  })
  if (!existing) {
    throw new Error("Post not found")
  }
  if (!actor.is_superuser && existing.authorId !== actor.id) {
    throw new Error("Not enough permissions")
  }

  const updates: Partial<typeof posts.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (typeof input.title === "string") {
    updates.title = input.title.trim()
  }
  if (typeof input.content === "string") {
    const validatedContent = validateContent(input.content)
    const plainText = extractText(validatedContent)
    updates.content = validatedContent
    updates.excerpt = buildExcerpt(plainText)
    updates.readingTime = readingTimeMinutes(plainText)
  }
  if (input.status) {
    updates.status = input.status
    if (input.status === "published" && !existing.publishedAt) {
      updates.publishedAt = new Date()
    } else if (input.status === "draft") {
      updates.publishedAt = null
    }
  }
  if (input.category_id !== undefined) {
    updates.categoryId = input.category_id || null
  }

  await db.update(posts).set(updates).where(eq(posts.id, postId))

  const updated = await getPostById(postId, actor)
  if (!updated) {
    throw new Error("Failed to load updated post")
  }
  return updated
}

export async function deletePostRecord(
  postId: string,
  actor: UserPublic,
): Promise<void> {
  const existing = await db.query.posts.findFirst({
    where: { id: postId },
  })
  if (!existing) {
    throw new Error("Post not found")
  }
  if (!actor.is_superuser && existing.authorId !== actor.id) {
    throw new Error("Not enough permissions")
  }
  await db.delete(posts).where(eq(posts.id, postId))
}

export async function listCategories(): Promise<CategoriesPublic> {
  const rows = await db
    .select()
    .from(categories)
    .orderBy(categories.name)

  const data: CategoryPublic[] = rows.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    created_at: toIso(cat.createdAt),
  }))

  return { data, count: data.length }
}

export async function createCategoryRecord(input: {
  name: string
  slug?: string | null
  description?: string | null
}): Promise<CategoryPublic> {
  const name = input.name.trim()
  const slug = slugify(input.slug?.trim() || name)
  const id = crypto.randomUUID()
  const now = new Date()

  await db.insert(categories).values({
    id,
    name,
    slug,
    description: input.description?.trim() || null,
    createdAt: now,
  })

  return {
    id,
    name,
    slug,
    description: input.description?.trim() || null,
    created_at: now.toISOString(),
  }
}
