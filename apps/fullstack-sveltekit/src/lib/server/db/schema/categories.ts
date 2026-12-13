import { index, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core"

export const categories = pgTable(
  "categories",
  {
    id: text("id").primaryKey(),
    name: varchar("name", { length: 100 }).notNull().unique(),
    slug: varchar("slug", { length: 100 }).notNull().unique(),
    description: varchar("description", { length: 255 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("categories_slug_idx").on(table.slug)],
)

export type TCategory = typeof categories.$inferSelect
export type TInsertCategory = typeof categories.$inferInsert
