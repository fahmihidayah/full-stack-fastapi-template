---
name: starter-app-development
description: Build, modify, secure, test, or configure features in starter-app using its layered React Router 7, Drizzle PostgreSQL, Better Auth, Zod, Paraglide i18n, and Vitest architecture. Use for new CRUD features, auth/ownership boundaries, database migrations, forms/error handling, environment/script config, UI/i18n copy, and testing/code review.
---

# Starter App Development

Read `../../../AGENTS.md` first — it is the repository-wide source of truth for stack rules, architecture layers, naming, and commands. This skill provides the operational workflow and boundary checklists across domains without duplicating `AGENTS.md`.

## 1. Feature Workflow & Architecture

1. Inspect the nearest modern reference feature (`app/features/posts/`, `app/features/categories/`, or `app/features/tags/`) before designing files. See `references/examples.md` for a quick map.
2. Trace the route in `app/routes.ts` into its loader/action and feature module.
3. Keep strict one-way dependencies: `schemas/db` + `schemas/form` → `queries` → `services` → `actions` / `loaders` → `routes` / `components`.
4. Extend a nearby feature pattern when local; extract a cross-feature helper only after two real consumers share the same domain behavior.
5. Never introduce `BaseRepository`, SQLite/`better-sqlite3`, `/dashboard`-era routes, or React Query.

## 2. Auth & Ownership Boundaries

- Better Auth configuration and client helpers live in `app/lib/auth.ts`, `app/lib/auth-client.ts`, and `app/features/auth/`.
- Protect route trees with `requireUser`, `requireAdmin`, or `requireApiAuth` from `app/features/users/middlewares/` and read the authenticated user from `userContext` (`app/features/users/contexts/user-context.ts`).
- Return `401` when unauthenticated and `403` when authenticated without permission.
- Scope every user-owned read and mutation by current user, membership, or role at the query/service layer (UI hiding is never authorization).
- Never log emails, tokens, cookies, session objects, credentials, or full user payloads.

## 3. Database & Migrations

1. Confirm the target database before any state-changing command; never run `db:push`, `db:reset`, `db:restore`, `db:migrate`, or `db:seed` against an unknown or production database.
2. Define PostgreSQL tables with `drizzle-orm/pg-core` under `app/features/<feature>/schemas/db/`, export from the feature barrel, and re-export from `app/db/schema/index.ts`.
3. Generate migrations with `bun run db:generate`; inspect the generated SQL in `drizzle/` and account for existing data before applying. Never edit an already-applied migration.
4. Keep Drizzle queries in `queries/` and wrap multi-step atomic operations in transactions in `services/`.

## 4. Forms, Validation & Error Handling

- Use native React Router `<form method="post">`, `FormData`, Zod `safeParse`, and `useActionData` (use an `intent` field when one action handles multiple mutations).
- Return recoverable field errors as `Record<string, string[] | undefined>`.
- Redirect on successful page mutations; throw or return `400`/`401`/`403`/`404` `Response` for expected HTTP failures; let unexpected errors reach an error boundary after `logger.scope(...)` contextual logging.
- Type caught values as `unknown` and narrow before reading properties. Never expose stack traces or secrets in user-facing messages or logs.

## 5. UI & Localization

- Reuse `app/components/ui/` primitives and feature-local composites before adding new abstractions.
- Preserve accessible labels, keyboard navigation, focus management, semantic HTML, and loading/error/empty states; use semantic theme tokens over hardcoded colors.
- Add user-facing copy to both `messages/en.json` and `messages/id.json`, then run `bun run i18n:compile`. Never hand-edit `app/paraglide/`.

## 6. Configuration & Environment

- Inspect `package.json`, `app/env.ts`, `.env.example`, and consuming modules before changing configuration. Always import `{ env }` from `~/env` rather than reading `process.env` directly.
- Never read `.env` values into output or commit secrets; keep `.env.example` updated with safe placeholders.
- Only remove config after confirming zero runtime or script consumers.

## 7. Testing & Verification

- Co-locate unit/integration tests as `*.test.ts` or `*.test.tsx`, mocking the next architectural boundary (queries mock db, services mock queries, actions/loaders mock services, components test visible roles/content/interactions).
- Add `// @vitest-environment jsdom` only to tests requiring a DOM.
- Cover the main success path plus validation failures, auth/ownership (`401`/`403`), absence (`404`), and rollback/cleanup paths.
- Run the narrowest check first (`bunx vitest run <file>`), then `bun run typecheck`, `bun run check`, and `bun run build` when routing, SSR, bundling, worker, or deployment behavior changes.
