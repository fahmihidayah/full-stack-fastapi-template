import { defineRelations } from "drizzle-orm"
import * as schema from "./schema/index"

export const databaseRelations = defineRelations(schema, (r) => ({
  users: {
    posts: r.many.posts({
      from: r.users.id,
      to: r.posts.authorId,
    }),
    media: r.many.media({
      from: r.users.id,
      to: r.media.ownerId,
    }),
    sessions: r.many.sessions({
      from: r.users.id,
      to: r.sessions.userId,
    }),
    accounts: r.many.accounts({
      from: r.users.id,
      to: r.accounts.userId,
    }),
  },
  sessions: {
    user: r.one.users({
      from: r.sessions.userId,
      to: r.users.id,
      optional: false,
    }),
  },
  accounts: {
    user: r.one.users({
      from: r.accounts.userId,
      to: r.users.id,
      optional: false,
    }),
  },
  categories: {
    posts: r.many.posts({
      from: r.categories.id,
      to: r.posts.categoryId,
    }),
  },
  posts: {
    author: r.one.users({
      from: r.posts.authorId,
      to: r.users.id,
      optional: false,
    }),
    category: r.one.categories({
      from: r.posts.categoryId,
      to: r.categories.id,
      optional: true,
    }),
  },
  media: {
    owner: r.one.users({
      from: r.media.ownerId,
      to: r.users.id,
      optional: false,
    }),
  },
}))
