# Fullstack TanStack Start Template

Standalone fullstack web application boilerplate built with **TanStack Start**, **Drizzle ORM (PostgreSQL)**, **Better Auth**, **Nodemailer + React Email**, **Lexical**, **shadcn/ui**, and **Paraglide i18n**.

## Stack

- **Framework**: TanStack Start + TanStack Router + TanStack Query (React 19, Vite 8, Tailwind CSS v4)
- **Database & ORM**: PostgreSQL + Drizzle ORM (`1.0.0-rc.4`, `postgres` driver, `defineRelations`)
- **Authentication**: Better Auth (`emailAndPassword`, password reset, optional Google OAuth via `GOOGLE_AUTH_ENABLED`, `admin()` plugin, `tanstackStartCookies()`)
- **Email**: Nodemailer (SMTP / Mailpit) rendering templates directly from `packages/react-email` (`new_account`, `reset_password`, `test_email`)
- **Media**: Local filesystem storage with `/api/media/:id/file` serving route
- **Testing**: Vitest (unit/integration) + Playwright (E2E)

## Database Tables

- `users`, `sessions`, `accounts`, `verifications` — Better Auth core + `admin()` plugin fields (`role`, `banned`, `banReason`, `banExpires`)
- `categories` — `id`, `name` (unique), `slug` (unique), `description`, `created_at`
- `posts` — `id`, `title`, `content` (Lexical JSON), `excerpt`, `reading_time`, `status` (`draft` | `published`), `category_id`, `author_id`, `created_at`, `updated_at`, `published_at`
- `media` — `id`, `filename`, `original_filename`, `content_type`, `size`, `storage_backend`, `storage_key` (unique), `width`, `height`, `alt_text`, `owner_id`, `created_at`

## Quick Start

1. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `BETTER_AUTH_SECRET`, and SMTP settings:

   ```bash
   cp .env.example .env
   ```

2. Push the Drizzle schema and seed the initial admin user + default categories:

   ```bash
   bun run db:setup
   ```

3. Start the development server:

   ```bash
   bun run dev
   ```

## Scripts

- `bun run dev` — Start Vite / TanStack Start dev server
- `bun run build` — Compile Paraglide i18n, typecheck, and build production bundle
- `bun run preview` — Preview production build
- `bun run db:generate` — Generate SQL migrations with Drizzle Kit
- `bun run db:push` — Push schema directly to PostgreSQL
- `bun run db:migrate` — Run generated migrations
- `bun run db:seed` — Seed initial admin user and default categories
- `bun run db:studio` — Open Drizzle Studio
- `bun run test` — Run Vitest unit tests
- `bun run test:e2e` — Run Playwright E2E tests (against PostgreSQL + Mailpit)
- `bun run typecheck` — Run TypeScript typechecking
- `bun run lint` / `bun run check` — Run Biome formatting & linting

## API Routes

- `GET/POST /api/auth/*` — Better Auth handler
- `GET /api/media/:id/file` — Serve uploaded local media files
- `GET /api/utils/health-check` — Database connectivity health check
- `POST /api/utils/test-email` — Admin-only test email endpoint (`{ "email_to": "user@example.com" }`)
