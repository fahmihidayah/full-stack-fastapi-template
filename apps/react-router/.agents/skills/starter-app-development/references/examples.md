# Reference Examples in starter-app

| Need | Start here |
| --- | --- |
| Full layered CRUD feature (schemas, queries, services, actions, loaders, components) | `app/features/posts/` |
| Taxonomy / simple resource CRUD | `app/features/categories/`, `app/features/tags/` |
| Better Auth server & client setup | `app/lib/auth.ts`, `app/lib/auth-client.ts`, `app/features/auth/` |
| Auth middlewares & `userContext` | `app/features/users/middlewares/`, `app/features/users/contexts/user-context.ts` |
| Route tree & middleware placement | `app/routes.ts` |
| Environment variable schema | `app/env.ts` |
| Database schema barrel | `app/db/schema/index.ts` |

`app/features/admin/` remains a valid maintenance target, but prefer `posts`, `categories`, and `tags` as the template for new features.
