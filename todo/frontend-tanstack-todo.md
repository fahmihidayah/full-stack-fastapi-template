# Improvement Plan: `apps/frontend-tanstack`

> **Current Readiness Rank:** #3 paired with `backend-fastapi` (6.5 / 10)  
> **Strength:** Modern TanStack Start SSR BFF architecture with `HttpOnly` cookie JWT storage (`createServerFn` + per-request Hey-API Axios clients), Tailwind v4 + shadcn/ui, Lexical rich-text editor, and Paraglide i18n (`en`/`id`).  
> **Primary Goal:** Finish the TanStack Start SSR migration (add Dockerfile & Compose service), remove the dead `items` feature & regenerate the OpenAPI client, fix confirmed auth/settings/SSR bugs, and add unit tests.  
> **Paired Guide:** See [backend-fastapi-todo.md](./backend-fastapi-todo.md) for the backend side of shared seam fixes.

---

## P0 — Finish SSR Migration & Fix OpenAPI Drift

### 1. Remove Dead `items` Feature & Regenerate OpenAPI Client
- **Files:**
  - `apps/frontend-tanstack/src/routes/admin/items.tsx`
  - `apps/frontend-tanstack/src/features/items/`
  - `apps/frontend-tanstack/src/components/Sidebar/AppSidebar.tsx` (line 22)
  - `apps/frontend-tanstack/tests/items.spec.ts`
  - `apps/frontend-tanstack/openapi.json` & `apps/frontend-tanstack/src/client/`
- **Problem:** `backend-fastapi` dropped the `item` table (`b03971520dee_drop_item_table.py`), leaving `/admin/items`, `ItemsService`, and `tests/items.spec.ts` hitting 404s. Running `scripts/generate-client.sh` currently breaks TypeScript compilation because `src/features/items/` imports `ItemsService`.
- **Instructions:**
  1. Delete `src/routes/admin/items.tsx`, `src/features/items/`, and `tests/items.spec.ts`.
  2. Remove the `Items` navigation item from `src/components/Sidebar/AppSidebar.tsx` (line 22) and any unused `items.*` translation keys in `messages/{en,id}.json`.
  3. Run `bash scripts/generate-client.sh` to sync `openapi.json` and `src/client/{sdk,types}.gen.ts` with `backend-fastapi`.
  4. Run `bun run --filter frontend-tanstack build` to verify zero TypeScript errors.

### 2. Add Production SSR `Dockerfile` & Wire into Docker Compose
- **Files:**
  - New: `apps/frontend-tanstack/Dockerfile`
  - Root `compose.yml` & `compose.override.yml` (line 90)
- **Problem:** `compose.yml` has no `frontend` SSR service, and Playwright (`compose.override.yml:90`) still targets `PLAYWRIGHT_BASE_URL=http://backend:8000` (which serves stale SPA files).
- **Instructions:**
  1. Configure a production server adapter (e.g., Nitro `node-server` or `bun`) and `"start"` script in `apps/frontend-tanstack/package.json`.
  2. Create a multi-stage `apps/frontend-tanstack/Dockerfile` that builds and runs the TanStack Start SSR server with `API_URL=http://backend:8000`.
  3. Add a `frontend` service to `compose.yml` / `compose.override.yml` routed via Traefik (`Host(\`${DOMAIN:-localhost}\`)`), while routing `/api` and `/docs` to `backend`.
  4. Point `PLAYWRIGHT_BASE_URL` in `compose.override.yml` to `http://frontend:3000` (matching the container port).

### 3. Fix Confirmed Frontend Bugs
- **Bug A — 403 Forbidden redirects authenticated users to `/login`:**
  - *Files:* `apps/frontend-tanstack/src/server/api-client.ts` (lines 88–95) & `src/router.tsx` (lines 12–19)
  - *Problem:* `withApiErrorHandling` prefixes both `401` and `403` with `UNAUTHORIZED_ERROR_PREFIX`, causing `handleApiError` to execute `window.location.href = "/login"` even on valid authorization denials (`403`).
  - *Fix:* Only apply `UNAUTHORIZED_ERROR_PREFIX` (and redirect to `/login`) on `401 Unauthorized`. Surface `403 Forbidden` as an error toast or "Access Denied" state.
- **Bug B — Superuser sees Delete Account (Danger Zone) tab:**
  - *File:* `apps/frontend-tanstack/src/routes/admin/settings.tsx` (lines 40–42)
  - *Problem:* `tabsConfig` has 3 items, and `currentUser?.is_superuser ? tabsConfig.slice(0, 3) : tabsConfig` returns all 3 tabs instead of hiding `"danger-zone"` (which the backend rejects with `403`).
  - *Fix:* Change `tabsConfig.slice(0, 3)` to `tabsConfig.filter((t) => t.value !== "danger-zone")` (or `tabsConfig.slice(0, 2)`).
- **Bug C — Devtools rendered unconditionally in production:**
  - *File:* `apps/frontend-tanstack/src/routes/__root.tsx` (line 55)
  - *Fix:* Lazy-load and render `TanStackRouterDevtools` only when `import.meta.env.DEV` is `true` (matching the pattern used in `apps/fullstack-tanstack/src/routes/__root.tsx:17-31`).

---

## P1 — SSR Hydration, Security & Tooling Fixes

### 4. Fix SSR Hydration Mismatches & Dark Mode FOUC
- **Files:**
  - `apps/frontend-tanstack/vite.config.ts` (lines 24–28)
  - `apps/frontend-tanstack/src/routes/__root.tsx` (line 66)
  - `apps/frontend-tanstack/src/components/language-provider.tsx` (line 40)
  - `apps/frontend-tanstack/src/components/theme-provider.tsx` (lines 37–41)
- **Problem:**
  - Paraglide uses `strategy: ["localStorage", "baseLocale"]` while `__root.tsx` hardcodes `<html lang="en">` → hydration mismatch whenever the user selects Indonesian (`id`).
  - `ThemeProvider` reads `localStorage` in initial state → hydration mismatch and flash of unstyled theme.
- **Instructions:**
  1. Switch Paraglide strategy to `["cookie", "baseLocale"]`, read the locale cookie on the server, and set `<html lang={locale}>` dynamically.
  2. Persist theme preference in a cookie (or inject a minimal inline `<head>` script before paint) and avoid reading `localStorage` during the initial render pass.

### 5. Add CSRF Middleware for Server Functions
- **File:** `apps/frontend-tanstack/src/start.ts` (create if not present)
- **Problem:** Currently relies solely on `SameSite=Lax` cookies for state-changing TanStack Start `createServerFn` calls.
- **Instructions:** Port the `createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" })` + `securityHeadersMiddleware` pattern from `apps/fullstack-tanstack/src/start.ts` to add defense-in-depth `Origin`/`Referer` verification and security headers at the BFF layer.

### 6. Fix Pre-Commit Biome Hook & Delete Leftover Migration Prompt
- **Files:**
  - Root `.pre-commit-config.yaml` (lines 27–32)
  - `apps/frontend-tanstack/tanstack-start-migration.md`
- **Instructions:**
  1. Update `local-biome-check` in `.pre-commit-config.yaml` to run `bunx biome check --write --no-errors-on-unmatched` scoped to `apps/frontend-tanstack/` instead of running `npm run lint` at the repo root.
  2. Delete `apps/frontend-tanstack/tanstack-start-migration.md` (94-line temporary AI migration prompt).

---

## P2 — Feature Completeness & Testing

### 7. Add Missing Admin UIs (Categories & Media Library)
- **Problem:** `backend-fastapi` already exposes full CRUD for `/api/v1/categories/` and `/api/v1/media/`, but `frontend-tanstack` has no management UI for either (media can only be uploaded inline inside the Lexical post editor).
- **Instructions:**
  1. Add `/admin/categories` (list, create, edit, delete — superuser-gated) using the generated `CategoriesService` via `createServerFn`.
  2. Add `/admin/media` (grid/table gallery, upload, copy URL, delete) using `MediaService`.

### 8. Add Frontend Unit Tests (Vitest)
- **Problem:** Currently has 0 unit/component tests (Playwright E2E only, Chromium only).
- **Instructions:**
  1. Add `vitest` + `@testing-library/react` to `apps/frontend-tanstack/package.json`.
  2. Add unit tests for `src/server/api-client.ts` (401 vs 403 handling, cookie options), Zod form schemas, and Lexical URL sanitization helpers.
  3. Enable at least one additional Playwright browser (e.g., Firefox or WebKit) in `playwright.config.ts` for CI smoke coverage.

---

## Architectural Advice
- **Keep `frontend-tanstack` strictly BFF-thin:** Never put business logic or direct DB access here; keep all mutations routed through `createServerFn` → generated Hey-API client → `backend-fastapi` so the OpenAPI contract stays clean.
- **Share UI/security patterns with `fullstack-tanstack`:** Both apps run TanStack Start + Tailwind v4 + shadcn/ui + Lexical + Paraglide—consider extracting shared Lexical components and security middleware into `packages/` if you plan to maintain both long-term.
