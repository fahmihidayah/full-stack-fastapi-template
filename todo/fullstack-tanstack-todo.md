# Improvement Plan: `apps/fullstack-tanstack`

> **Current Readiness Rank:** #2 (7.6 / 10)  
> **Strength:** Cleanest Day-1 developer experience, zero legacy/foreign branding, passing `tsc --noEmit` & Playwright E2E, modern TanStack Start + Drizzle 1.0 RC + Better Auth + Tailwind v4 stack.  
> **Primary Goal:** Make it **production-deployable** (server runtime + Dockerfile), close the raw `/api/auth/*` rate-limit bypass & CSRF gap, sync Drizzle migrations, and fix media/email/SSR edge cases.

---

## P0 — Production Deployability & Critical Security Fixes

### 1. Add a Production Server Adapter, `start` Script & `Dockerfile`
- **Files:**
  - `apps/fullstack-tanstack/vite.config.ts`
  - `apps/fullstack-tanstack/package.json` (lines 6–24)
  - New: `apps/fullstack-tanstack/Dockerfile`
- **Problem:** `package.json` only has `vite preview` (not production-safe), `vite.config.ts` has no Nitro/Node/Bun server adapter configured, and there is no production `Dockerfile`.
- **Instructions:**
  1. Add a production runtime adapter (e.g., `nitro()` plugin in `vite.config.ts` targeting `node-server` or `bun`, or a lightweight Node/Bun HTTP entry wrapping `dist/server/server.js`).
  2. Add `"start": "node .output/server/index.mjs"` (or Bun equivalent) to `package.json`.
  3. Create a multi-stage `apps/fullstack-tanstack/Dockerfile` (install → build → minimal non-root runner with healthcheck hitting `/api/utils/health-check`).
  4. Wire an optional `fullstack-tanstack` profile/service into root `compose.yml` and add a GitHub Actions CI job (`typecheck`, `check`, `test`, `build`).

### 2. Close the Rate-Limit Bypass on Better Auth Raw Endpoints
- **Files:**
  - `apps/fullstack-tanstack/src/lib/auth.ts`
  - `apps/fullstack-tanstack/src/routes/api/auth/$.ts`
- **Problem:** `auth.functions.ts` rate-limits server functions (`loginFn`, `registerUserFn`, `recoverPasswordFn`), but Better Auth's raw endpoints (`/api/auth/sign-in/email`, `/api/auth/sign-up/email`, etc.) are publicly reachable without rate limiting.
- **Instructions:**
  1. Enable Better Auth's built-in `rateLimit` configuration in `src/lib/auth.ts` (e.g., `enabled: true`, `window: 60`, `max: 20`, with stricter custom rules for `/sign-in/email`, `/sign-up/email`, `/request-password-reset`), backed by `storage: "database"` (or Redis when scaled).
  2. Alternatively (or additionally), wrap `src/routes/api/auth/$.ts` handlers with your rate-limiter middleware for state-changing `POST` requests.

### 3. Close CSRF Gap on `/api/utils/test-email` & Harden Rate Limiter
- **Files:**
  - `apps/fullstack-tanstack/src/start.ts` (lines 4–6)
  - `apps/fullstack-tanstack/src/routes/api/utils/test-email.ts`
  - `apps/fullstack-tanstack/src/features/security/rate-limit.ts` (lines 22, 51–60)
- **Problem:**
  - `createCsrfMiddleware` is filtered strictly to `ctx.handlerType === "serverFn"`, leaving `POST /api/utils/test-email` unprotected.
  - The in-memory `buckets` `Map` in `rate-limit.ts` has no maximum entry cap (vulnerable to memory exhaustion via random keys/IPs), and `getClientIp()` blindly trusts the first `x-forwarded-for` header.
- **Instructions:**
  1. Either convert `test-email` into a `createServerFn` (guarded by `adminMiddleware` + automatic CSRF) or extend `createCsrfMiddleware` to cover `/api/utils/*`.
  2. Add a `MAX_BUCKETS` cap (e.g., `10_000`) with oldest-entry eviction in `rate-limit.ts`, and gate `x-forwarded-for` parsing behind an explicit `TRUST_PROXY=true` env flag in `src/env.ts`.

### 4. Stop Emailing Plaintext Passwords on Admin User Creation
- **File:** `apps/fullstack-tanstack/src/features/user/server/users.functions.ts` (lines 91–102)
- **Problem:** `createUserFn` sends `data.password` in cleartext via `sendNewAccountEmail`.
- **Instructions:** Replace plaintext password emailing with a one-time password-setup / reset link generated via Better Auth (or send an invite email without the password).

---

## P1 — Data Integrity, Migrations, Lint & SSR Hydration

### 5. Fix Drizzle Migration Drift
- **Files:**
  - `apps/fullstack-tanstack/drizzle/20261207032358_fat_princess_powerful/migration.sql`
  - `apps/fullstack-tanstack/package.json` (`db:setup`)
- **Problem:** 5 indexes defined in `src/features/*/schemas/db.ts` (`sessions_user_id_idx`, `accounts_user_id_idx`, `verifications_identifier_idx`, `posts_status_created_at_idx`, `posts_author_status_idx`) are missing from `migration.sql`, while 2 removed indexes remain.
- **Instructions:**
  1. Run `bun run --filter fullstack-tanstack db:generate` to create a clean follow-up migration syncing all indexes.
  2. Switch `db:setup` (or add `db:setup:prod`) to use `db:migrate` instead of `db:push` so production deployments use versioned migrations.

### 6. Fix Media Upload OOM, Orphaned Files & Full-Table Scan
- **Files:**
  - `apps/fullstack-tanstack/src/features/media/server/media.functions.ts` (lines 77, 97–118)
  - `apps/fullstack-tanstack/src/features/user/server/users.functions.ts` (lines 204, 287)
  - `apps/fullstack-tanstack/src/routes/api/media/$id/file.ts` (lines 29–38)
- **Problem:**
  - `uploadMediaFn` calls `await file.arrayBuffer()` *before* checking `file.size > maxBytes`.
  - If `db.insert(media)` throws, the saved file is orphaned on disk.
  - Deleting a user cascades `media` rows in Postgres but leaves their files on disk.
  - Non-owner media downloads run `ilike(posts.content, '%/api/media/${record.id}/file%')` (full-table text scan).
- **Instructions:**
  1. Validate `file.size <= maxBytes` *before* reading `arrayBuffer()`.
  2. Wrap `db.insert(media)` in `try/catch` and call `deleteMediaFile(storageKey)` on error.
  3. Before deleting a user in `deleteUserFn` / `deleteUserMeFn`, query their `media.storageKey` rows and unlink files after the DB delete succeeds.
  4. Add a `post_media` join table (or an `isPublic` boolean on `media`) to replace the `ilike` scan in `api/media/$id/file.ts`.

### 7. Fix Email-Change Verification Lockout
- **Files:**
  - `apps/fullstack-tanstack/src/features/user/server/users.functions.ts` (lines 231–236)
  - `apps/fullstack-tanstack/src/features/email/service.ts` (lines 180–215)
- **Problem:** `updateUserMeFn` sets `emailVerified: false` on email change without sending a verification email, and there is no "Resend verification email" button. Also `generateVerificationEmail` uses inline HTML instead of a React Email template.
- **Instructions:**
  1. Use Better Auth's built-in `changeEmail` flow (or call `sendVerificationEmail` immediately after email change) when `REQUIRE_EMAIL_VERIFICATION=true`.
  2. Add a "Resend verification email" UI action on login/settings, and move the verification email template into `packages/react-email`.

### 8. Fix Biome Failures, `.gitignore` & SSR Hydration Mismatches
- **Files:**
  - `apps/fullstack-tanstack/src/features/security/security-headers.ts` (lines 24, 41–42)
  - `apps/fullstack-tanstack/biome.json` (lines 5–15)
  - `apps/fullstack-tanstack/.gitignore`
  - `apps/fullstack-tanstack/vite.config.ts` (line 27)
  - `apps/fullstack-tanstack/src/routes/__root.tsx` (lines 64–65, 84)
  - `apps/fullstack-tanstack/src/components/theme-provider.tsx`
- **Instructions:**
  1. Run `bun run --filter fullstack-tanstack lint` to format `security-headers.ts`, exclude `!**/playwright/**/*` and `!**/test-results/**/*` in `biome.json`, and add `uploads/` and `coverage/` to `.gitignore` (delete the committed test PNG in `uploads/2026/12/`).
  2. Switch Paraglide `strategy` from `["localStorage", "baseLocale"]` to `["cookie", "baseLocale"]` and set `<html lang={locale}>` dynamically on the server to eliminate hydration mismatches for `id`.
  3. Add a tiny inline blocking `<script>` in `RootDocument` `<head>` (or cookie-backed theme) to eliminate dark-mode FOUC.

---

## P2 — Completeness, Scalability & Observability

### 9. Complete or Prune Unused UI/Server Functions & Minor Bugs
- **Files:**
  - `apps/fullstack-tanstack/src/features/categories/server/categories.functions.ts` (lines 80, 120, 139)
  - `apps/fullstack-tanstack/src/features/media/server/media.functions.ts`
  - `apps/fullstack-tanstack/src/routes/admin/users.tsx` (lines 26, 38)
  - `apps/fullstack-tanstack/src/components/Common/ErrorComponent.tsx` (lines 23–25)
  - `apps/fullstack-tanstack/src/features/user/components/GoogleLoginButton.tsx` (lines 12, 26, 31, 41)
  - `apps/fullstack-tanstack/package.json` (line 65)
- **Instructions:**
  1. Build Admin Categories and Media Library pages using the already-implemented `categories.functions.ts` and `media.functions.ts` (or remove unused functions if keeping the starter minimal), and catch unique/FK constraint errors cleanly in `categories.functions.ts`.
  2. Replace hardcoded `limit: 100` in `admin/users.tsx` with server-side pagination (`page`/`limit` search params).
  3. Fix `ErrorComponent`: accept `{ error, reset }` props, render a "Try again" button, fix invalid `<Link><Button>` nesting using `<Button asChild>`, and link to `/` instead of `/admin`.
  4. Move hardcoded strings in `GoogleLoginButton.tsx` into `messages/{en,id}.json`, remove unused `react-error-boundary`, and replace leftover `public/assets/images/fastapi-*.svg` branding.

### 10. Add Structured Logging & Expand Vitest Coverage
- **File:** `apps/fullstack-tanstack/vitest.config.ts` (lines 17–25)
- **Instructions:**
  1. Add `pino` (or a lightweight JSON logger) with per-request correlation IDs in a global TanStack Start middleware (`src/start.ts`).
  2. Add optional S3 storage support (`storage.ts` already types `storageBackend: "local" | "s3"`).
  3. Expand `vitest.config.ts` `coverage.include` beyond the 8 pure utility files and add tests for `auth-middleware.ts`, `*.functions.ts`, and `src/routes/api/*`.

---

## Architectural Advice
- **This is your best candidate for a flagship TypeScript starter:** Once you add the production server adapter + Dockerfile (Item #1) and fix the Better Auth rate-limit gap (Item #2), `fullstack-tanstack` gives you 90% of `react-router`'s power with half the complexity and zero legacy baggage.
- **Keep `packages/react-email` as the single source of truth for emails:** Migrate `generateVerificationEmail` into `packages/react-email` so all email templates share one design system.
