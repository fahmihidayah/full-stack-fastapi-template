import "dotenv/config"
import { eq } from "drizzle-orm"
import { createBetterAuth } from "../src/lib/server/auth-core"
import { databaseClient, db } from "../src/lib/server/database"
import { categories, users } from "../src/lib/server/db/schema/index"
import { env } from "../src/lib/server/env"

const auth = createBetterAuth()

const DEFAULT_CATEGORIES = [
  {
    name: "Engineering",
    slug: "engineering",
    description: "Software architecture, backend, and frontend articles",
  },
  {
    name: "Product",
    slug: "product",
    description: "Product updates, roadmaps, and announcements",
  },
  {
    name: "General",
    slug: "general",
    description: "General notes and miscellaneous posts",
  },
] as const

async function seedAdminUser() {
  const email = env.FIRST_SUPERUSER.toLowerCase()
  const existing = await db.query.users.findFirst({
    where: { email },
  })

  if (existing) {
    if (existing.role !== "admin" || !existing.emailVerified) {
      await db
        .update(users)
        .set({
          role: "admin",
          emailVerified: true,
          banned: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
    }
    console.log(`[seed] Admin user already exists: ${email}`)
    return
  }

  const created = await auth.api.signUpEmail({
    body: {
      email,
      password: env.FIRST_SUPERUSER_PASSWORD,
      name: env.FIRST_SUPERUSER_NAME,
    },
  })

  await db
    .update(users)
    .set({
      role: "admin",
      emailVerified: true,
      banned: false,
      updatedAt: new Date(),
    })
    .where(eq(users.id, created.user.id))

  console.log(`[seed] Created admin user: ${email}`)
}

async function seedCategories() {
  for (const item of DEFAULT_CATEGORIES) {
    const existing = await db.query.categories.findFirst({
      where: { slug: item.slug },
    })
    if (!existing) {
      await db.insert(categories).values({
        id: crypto.randomUUID(),
        name: item.name,
        slug: item.slug,
        description: item.description,
      })
      console.log(`[seed] Created category: ${item.name}`)
    }
  }
}

async function main() {
  try {
    await seedAdminUser()
    await seedCategories()
    console.log("[seed] Done")
  } finally {
    await databaseClient.end()
  }
}

main().catch((err) => {
  console.error("[seed] Failed:", err)
  process.exit(1)
})
