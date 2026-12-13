import { createServerFn } from "@tanstack/react-start"
import { count, eq } from "drizzle-orm"
import { z } from "zod"
import { categories } from "@/db/schema"
import { slugify } from "@/features/posts/content"
import type { CategoriesPublic, CategoryPublic } from "@/features/posts/types"
import { adminMiddleware, authMiddleware } from "@/lib/auth-middleware"
import { db } from "@/lib/database"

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

function mapCategory(row: typeof categories.$inferSelect): CategoryPublic {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    created_at: row.createdAt ? row.createdAt.toISOString() : null,
  }
}

export const getCategoriesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(readCategoriesInputSchema)
  .handler(async ({ data }): Promise<CategoriesPublic> => {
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
  .middleware([adminMiddleware])
  .validator(createCategoryInputSchema)
  .handler(async ({ data }): Promise<CategoryPublic> => {
    const name = data.name.trim()
    if (!name) throw new Error("Category name must not be blank")
    const slug = slugify(data.slug || name)
    if (!slug) {
      throw new Error("Category slug must contain alphanumeric characters")
    }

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
  .middleware([adminMiddleware])
  .validator(updateCategoryInputSchema)
  .handler(async ({ data }): Promise<CategoryPublic> => {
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
      if (!slug) {
        throw new Error("Category slug must contain alphanumeric characters")
      }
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
  .middleware([adminMiddleware])
  .validator(categoryIdInputSchema)
  .handler(async ({ data }) => {
    const existing = await db.query.categories.findFirst({
      where: { id: data.id },
    })
    if (!existing) throw new Error("Category not found")

    await db.delete(categories).where(eq(categories.id, data.id))
    return { message: "Category deleted successfully" }
  })
