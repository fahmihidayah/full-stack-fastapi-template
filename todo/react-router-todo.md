# Improvement Plan: `apps/react-router`

> **Current Readiness Rank:** #1 (8.2 / 10)  
> **Strength:** Most production-complete starter (24-permission RBAC, full 5-entity Admin UI, S3 + Sharp WebP, SMTP/Resend + RabbitMQ worker, Prometheus/Sentry/W3C tracing, 59 Vitest tests).  
> **Primary Goal:** Fix broken local E2E/Docker plumbing, strip leftover project branding and dead dependencies, and resolve half-wired features (`admin/settings`, dark mode, GTM consent, `tags`/`audit-log`).

---

## P0 — Fix Broken Dev, Test & Docker Plumbing

### 1. Fix Playwright Port Mismatch & Unimplemented E2E Helpers
- **Files:**
  - `apps/react-router/playwright.config.ts` (lines 19, 34)
  - `apps/react-router/vite.config.ts` (lines 9, 14)
  - `apps/react-router/app/lib/auth-client.ts` (line 13)
  - `apps/react-router/e2e/utils/database.ts` (lines 15–39)
  - `apps/react-router/e2e/utils/email.ts` (lines 22–27, 76–79)
- **Problem:** `vite.config.ts` binds port `3001` with `strictPort: true`, while `playwright.config.ts` and `auth-client.ts` fall back to `http://localhost:5173`. In addition, `resetTestDatabase`, `seedTestData`, `cleanupTestData`, `getTestEmails`, and `clearTestEmails` are unimplemented `TODO` stubs.
- **Instructions:**
  1. Standardize the default dev/test port to `3001` (or read `process.env.PORT ?? "3001"`) across `playwright.config.ts` (`baseURL` and `webServer.url`) and `app/lib/auth-client.ts`.
  2. Implement `e2e/utils/database.ts` using your Drizzle client against a dedicated test DB (truncate tables or run `db:seed` idempotently).
  3. Implement `e2e/utils/email.ts` against the Mailpit HTTP API (similar to `apps/fullstack-tanstack/tests/utils/mailpit.ts`) so password reset and email verification E2E tests are deterministic.
- **Verify:** Run `bun run --filter starter-app test:e2e` against a fresh DB + Mailpit.

### 2. Fix Broken `docker-compose.yml`
- **Files:**
  - `apps/react-router/docker-compose.yml` (lines 35, 46, 50, 73, 80–85)
  - `apps/react-router/Dockerfile`
- **Problem:** `docker-compose.yml` specifies `target: migrator` (which does not exist in `Dockerfile` — only `base`, `deps`, `build`, `runner` exist) and attaches services to `app-network` even though `networks:` only declares external `web`.
- **Instructions:**
  1. Add a `migrator` stage to `Dockerfile` (extending `build` with `CMD ["bun", "run", "db:migrate"]`), or point the migrator service to `target: build` with an explicit command.
  2. Define `app-network:` under `networks:` in `docker-compose.yml` (or standardize all services onto `web`).
- **Verify:** Run `docker compose -f apps/react-router/docker-compose.yml config` and confirm zero validation errors.

---

## P1 — Strip Boilerplate Leftovers & Dead Dependencies

### 3. Remove Personal / Foreign Project Branding
- **Files:**
  - `apps/react-router/app/env.ts` (lines 129, 193, 196)
  - `apps/react-router/docker-compose.yml` (lines 7, 42, 69)
  - `apps/react-router/docker-compose.prod.yml` (lines 6–7, 33–37, 44)
  - `apps/react-router/Jenkinsfile` (lines 10, 15, 20)
  - `apps/react-router/vitest.config.ts` (line 15)
  - `apps/react-router/app/routes/admin/_index.tsx` (lines 8–9)
- **Problem:** Hardcoded references to `learning-tracker`, `Catat Progress`, `ghcr.io/fahmihidayah/learning-tracker`, and `catat-progres.fahmihidayah.my.id`.
- **Instructions:**
  1. Replace all hardcoded app names, Docker image registries, and domains with generic starter defaults (`starter-app` / `example.com`) or environment variables (`APP_NAME`, `APP_DOMAIN`, `IMAGE_NAME`).
  2. Update `apps/react-router/package.json` `"name"` from `"starter-app"` to `"fullstack-react-router"` (and update root `package.json` line 15 `dev:react-router` filter to match).

### 4. Clean Up Unused Dependencies & Monorepo Lockfile Conflicts
- **Files:**
  - `apps/react-router/package.json`
  - `apps/react-router/bun.lock`, `.npmrc`, `.pnpmfile.cjs`, `pnpm-workspace.yaml`
- **Problem:** `eslint`, `eslint-config-next`, `eslint-plugin-drizzle` (misplaced in `dependencies`), `prettier`, and `pg` / `@types/pg` are installed despite Biome and `postgres` (postgres.js) being used. Nested `bun.lock` and pnpm config files conflict with the root Bun workspace.
- **Instructions:**
  1. Remove `eslint`, `eslint-config-next`, `eslint-plugin-drizzle`, `prettier`, `pg`, and `@types/pg` from `package.json`.
  2. Delete `apps/react-router/bun.lock`, `pnpm-workspace.yaml`, `.pnpmfile.cjs`, and `.npmrc` (if redundant with root).
  3. Run `bun install` at the workspace root to verify clean resolution.

---

## P2 — Complete or Prune Half-Built Features & Privacy/Theme Bugs

### 5. Fix Privacy Consent vs. Google Tag Manager
- **Files:**
  - `apps/react-router/app/root.tsx` (line 73)
  - `apps/react-router/app/features/privacy/components/consent-banner.tsx` (lines 234–248)
- **Problem:** `<GoogleTagManagerHead>` loads GTM immediately on page load before the user grants analytics consent, and `ConsentBanner` only writes to `localStorage` without persisting to the `user_consents` table despite `consent.service.ts` already existing.
- **Instructions:**
  1. Only render `<GoogleTagManagerHead>` when analytics consent is granted (read from a consent cookie during SSR or inject dynamically on consent acceptance).
  2. Wire `ConsentBanner` to call a server action backed by `consent.service.ts` for authenticated users (and a cookie for guests).
  3. Replace hardcoded English strings in `ConsentBanner` with Paraglide message keys (`messages/en.json`, `messages/id.json`).

### 6. Fix Dark Mode Setup
- **Files:**
  - `apps/react-router/app/root.tsx`
  - `apps/react-router/app/components/ui/sonner.tsx` (line 10)
  - `apps/react-router/package.json` (line 107)
- **Problem:** `next-themes` is imported in `sonner.tsx`, but no `ThemeProvider` wraps the app and there is no working theme switcher.
- **Instructions:**
  - **Option A (Recommended):** Implement an SSR-safe cookie-backed theme provider (avoiding FOUC by setting the `dark` class on `<html>` in `app/root.tsx` from the loader) + a theme toggle button in both public and admin headers, and remove `next-themes`.
  - **Option B:** Wrap `app/root.tsx` in `next-themes` `ThemeProvider` (`attribute="class"`, `suppressHydrationWarning` on `<html>`) and add a theme toggle.

### 7. Resolve Stubbed Pages & Unused Feature Scaffolds
- **Files:**
  - `apps/react-router/app/routes/admin/settings.tsx` (stub UI, no `<Form>` or `action`, hardcoded languages)
  - `apps/react-router/app/routes/admin/_index.tsx` (static "Recent Activity" placeholder)
  - `apps/react-router/app/features/page/components/contact/contact-form.tsx` (lines 9, 25 — hardcoded `mailto:hello@example.com`)
  - `apps/react-router/app/features/audit-log/` (never invoked)
  - `apps/react-router/app/features/tags/` (schema only, no join table/UI)
- **Instructions:**
  1. Either implement real site settings in `admin/settings.tsx` (with `enforceRoutePermissions`) or remove the route and redirect admins to `/account/settings`.
  2. Wire `auditLogService.log` into admin mutations (`users`, `roles`, `posts`, `categories`, `media`) and display real recent audit events + DB entity counts on `admin/_index.tsx`.
  3. Either complete `tags` (add `post_tags` join table + admin CRUD) or delete `app/features/tags/` and its table so the schema stays lean.
  4. Replace the `mailto:` handler in `contact-form.tsx` with a rate-limited server `action` using `app/features/email/` and an `env.CONTACT_EMAIL` config variable.

---

## P3 — Security Polish & Test Coverage Expansion

### 8. Constant-Time Metrics Token Check
- **File:** `apps/react-router/app/routes/api/metrics.tsx` (line 13)
- **Instruction:** Replace `token !== env.OBSERVABILITY_METRICS_TOKEN` with `crypto.timingSafeEqual` on equal-length UTF-8 buffers to prevent timing attacks.

### 9. Expand Unit Test Coverage & Raise Thresholds
- **File:** `apps/react-router/vitest.config.ts` (lines 62–94)
- **Problem:** Global coverage thresholds are low (`lines: 34%`, `functions: 30%`, `branches: 25%`), and `posts`, `roles`, `observability`, and `worker/email.worker.ts` have zero unit tests.
- **Instruction:** Add unit/integration tests for `posts` (loaders/actions/queries), `roles` (CRUD + permission sync), `observability` middleware, and `worker/email.worker.ts`, then gradually raise global coverage floors to ≥60%.

---

## Architectural Advice
- **Keep the RBAC + Observability core:** This starter's `enforceRoutePermissions` pattern and observability middleware are its biggest differentiators—document them in a short `ARCHITECTURE.md` inside `apps/react-router/`.
- **Make Redis & RabbitMQ strictly opt-in for local dev:** Ensure `bun run dev` works cleanly with **only PostgreSQL** running (falling back to in-memory rate limiting and direct SMTP/console email) so onboarding new developers takes under 2 minutes.
