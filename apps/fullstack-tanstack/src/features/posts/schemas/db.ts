import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core"
import { categories } from "@/features/categories/schemas/db"
import { users } from "@/features/user/schemas/db"

export type PostStatus = "draft" | "published"

export const posts = pgTable(
  "posts",
  {
    id: text("id").primaryKey(),
    title: varchar("title", { length: 255 }).notNull(),
    content: text("content").notNull(),
    excerpt: varchar("excerpt", { length: 300 }),
    readingTime: integer("reading_time").notNull().default(1),
    status: varchar("status", { length: 20 })
      .$type<PostStatus>()
      .notNull()
      .default("draft"),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "restrict",
    }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    index("posts_category_id_idx").on(table.categoryId),
    index("posts_author_id_idx").on(table.authorId),
    index("posts_status_created_at_idx").on(table.status, table.createdAt),
    index("posts_author_status_idx").on(table.authorId, table.status),
  ],
)

export type TPost = typeof posts.$inferSelect
export type TInsertPost = typeof posts.$inferInsert
