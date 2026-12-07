import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core"
import { users } from "@/features/user/schemas/db"

export type MediaStorageBackend = "local" | "s3"

export const media = pgTable(
  "media",
  {
    id: text("id").primaryKey(),
    filename: varchar("filename", { length: 255 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    contentType: varchar("content_type", { length: 255 }).notNull(),
    size: integer("size").notNull(),
    storageBackend: varchar("storage_backend", { length: 50 })
      .$type<MediaStorageBackend>()
      .notNull()
      .default("local"),
    storageKey: varchar("storage_key", { length: 512 }).notNull().unique(),
    width: integer("width"),
    height: integer("height"),
    altText: varchar("alt_text", { length: 255 }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("media_storage_key_idx").on(table.storageKey),
    index("media_owner_id_idx").on(table.ownerId),
  ],
)

export type TMedia = typeof media.$inferSelect
export type TInsertMedia = typeof media.$inferInsert
