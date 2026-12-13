# Fullstack TanStack Starter (`apps/fullstack-tanstack`)

Fullstack React application built with **TanStack Start**, **TanStack Router**, **TanStack Query**, **Drizzle ORM** (PostgreSQL), **Better Auth**, **Tailwind CSS v4**, **Paraglide JS** i18n, and **Lexical** rich text editor.

## Architecture

- `src/features/<domain>/`: Feature-sliced modules (`user`, `posts`, `categories`, `media`, `email`, `security`), each containing its own `schemas/`, `server/*.functions.ts`, `queries.ts`, `components/`, and unit tests (`*.test.ts`).
- `src/lib/`: Shared server/client infrastructure (`auth.ts`, `auth-client.ts`, `auth-session.ts`, `auth-middleware.ts`, `database.ts`, `errors.ts`, `url.ts`).
- `src/routes/`: File-based TanStack Router pages and `src/routes/api/` HTTP handlers.
- `src/start.ts`: TanStack Start entry registering global request middleware (security headers).
- `src/env.ts`: Runtime environment validation with `@t3-oss/env-core` and Zod v4.

## Key Commands

- `bun run dev`: Start Vite dev server.
- `bun run db:setup`: Push Drizzle schema and run `seeds/index.ts`.
- `bun run typecheck`: TypeScript strict check (`tsc --noEmit`).
- `bun run check`: Biome lint & format check.
- `bun run test` / `bun run test:coverage`: Run Vitest unit tests (and V8 coverage).
- `bun run test:e2e`: Run Playwright E2E tests.
