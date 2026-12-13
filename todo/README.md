# Fullstack Starters Comparison & Improvement Roadmap

Deep technical comparison of the fullstack and backend starters in `apps/` (excluding `django-web` and `fullstack-sveltekit`), evaluated on **readiness to develop**, **architecture**, **feature completeness**, **security**, **testing**, and **production deployability**.

## Per-App Improvement Guides

- [react-router-todo.md](./react-router-todo.md) — `apps/react-router` (Rank #1)
- [fullstack-tanstack-todo.md](./fullstack-tanstack-todo.md) — `apps/fullstack-tanstack` (Rank #2)
- [backend-fastapi-todo.md](./backend-fastapi-todo.md) — `apps/backend-fastapi` (Rank #3 — paired with `frontend-tanstack`)
- [frontend-tanstack-todo.md](./frontend-tanstack-todo.md) — `apps/frontend-tanstack` (Rank #3 — paired with `backend-fastapi`)
- [backend-go-todo.md](./backend-go-todo.md) — `apps/backend-go` (Rank #4)

---

## 1. Ranking: Most Ready to Least Ready to Use

| Rank | Starter | Readiness Score | Summary |
| :--- | :--- | :--- | :--- |
| **1** | **`apps/react-router`** | **8.2 / 10** | **Most production-ready & feature-complete.** Real SSR server (`@react-router/serve`), Dockerfile, standalone email worker, 24-permission RBAC, S3 + Sharp WebP, Redis rate limiting, Prometheus/Sentry/W3C tracing, and 59 Vitest tests. Needs a quick cleanup pass (Playwright port `3001`, 2 lines in `docker-compose.yml`, leftover `learning-tracker` branding). |
| **2** | **`apps/fullstack-tanstack`** | **7.6 / 10** | **Cleanest Day-1 local dev experience.** Zero foreign branding, zero `TODO`s, passing `tsc` + Playwright E2E (Postgres + Mailpit), cohesive TanStack Start + Drizzle + Better Auth stack. Ranked #2 because it **lacks a production server adapter / `start` script / `Dockerfile`**, has Drizzle migration drift, raw `/api/auth/*` rate-limit bypass, no Categories/Media UI, and no observability. |
| **3** | **`apps/backend-fastapi` + `apps/frontend-tanstack`** | **6.5 / 10** | **Strongest backend in isolation** (Python 3.14, `mypy --strict` + `ty` + `ruff`, ≥90% CI-enforced pytest coverage on Postgres), **but currently broken at the fullstack seam** after the TanStack Start SSR migration (broken Docker build expecting old static SPA, stale `openapi.json` & dead `items` CRUD, unauthenticated `GET /api/v1/media/` metadata leak). |
| **4** | **`apps/backend-go`** | **4.8 / 10** | **Backend-only and least ready.** Not drop-in compatible with `frontend-tanstack`, has a **guaranteed nil-pointer panic on graceful shutdown** under default config (`REDIS_ENABLE=false`, `OTEL_ENABLE=false`), broken `go test -short ./...`, split `sqlx` + `ent` / JWT + SCS architectural debt, and zero monorepo/CI integration. |

---

## 2. Side-by-Side Comparison Matrix

| Dimension | `react-router` | `fullstack-tanstack` | `backend-fastapi` + `frontend-tanstack` | `backend-go` |
| :--- | :--- | :--- | :--- | :--- |
| **Core Stack** | React Router 8.5 SSR, React 19, Drizzle 1.0 RC, Better Auth 1.7.7 | TanStack Start/Router/Query/Table v9, Drizzle 1.0 RC, Better Auth 1.7.7 | FastAPI 0.141 (Py 3.14), SQLModel, Alembic + TanStack Start BFF | Go 1.27, Chi v5, `sqlx` + `ent` (dual), Goose v3 |
| **Auth & RBAC** | Better Auth + Google OAuth + reCAPTCHA + **24-permission RBAC** | Better Auth + Google OAuth + 2-tier (`user`/`admin`) | Custom HS256 JWT (8d, no refresh) in `HttpOnly` cookie + `is_superuser` | Dual: custom HS256 JWT + legacy SCS cookie sessions |
| **CRUD Completeness** | Users, Roles, Categories, Posts, Media (all 5 in Admin UI); `tags` & `audit-log` partial | Users, Posts in UI; Categories & Media have server fns but **no UI** | Backend: Users, Categories, Posts, Media. Frontend: Users, Posts, **dead Items** (no Categories/Media UI) | Users, Categories, Posts, Media + legacy Books/Authors (no frontend) |
| **Media & Email** | Local + S3 + `sharp` WebP; SMTP/Resend + RabbitMQ worker | Local only (magic-byte validated); Nodemailer + React Email | Local + S3 + Pillow WebP; SMTP `BackgroundTasks` + Jinja2 | Local + pure-Go S3 SigV4 + lossless WebP; SMTP + `html/template` |
| **Observability** | Structured JSON logs, W3C `traceparent`, Prometheus `/api/metrics`, Sentry, `/api/health` + `/api/ready` | `console.error` only, `/api/utils/health-check` | Sentry only, `/api/v1/utils/health-check/` | `slog` + full OpenTelemetry (OTLP) + Grafana/Prometheus/Jaeger/Loki |
| **Security Posture** | Strong (CSP/HSTS/COOP, Redis rate limit, Better Auth) | Good baseline, but `/api/auth/*` bypasses rate limit & `/api/utils/test-email` misses CSRF | Good BFF cookie & Argon2id, but **public `GET /api/v1/media/`** & no rate limiting/headers | Argon2id + security headers, but spoofable `X-Forwarded-For` & un-rate-limited legacy auth |
| **Tests** | **59 Vitest** + 9 Playwright (port mismatch `5173` vs `3001`, stubbed DB/email utils) | **10 Vitest** (narrow 8-file coverage) + **7 Playwright (passing)** | **11 Pytest (≥90% CI)** + 8 Playwright (`items.spec.ts` broken, 0 frontend unit tests) | 17 `*_test.go` (55.4% cov, **`-short` broken**, 0 SQL repo tests for new domains) |
| **Prod Deployability** | `@react-router/serve` + `Dockerfile` + worker build (compose needs 2 fixes) | **No prod server adapter, no `start` script, no `Dockerfile`** | **Docker build broken** (expects old static SPA in `app/frontend`) | Multi-stage distroless `Dockerfile` (fragile `git describe`), not in root compose/CI |

---

## 3. Pros, Cons, Strengths & Weaknesses

### 1. `apps/react-router`
- **Strengths:** Clean vertical feature slices (`schemas → queries → services → loaders/actions → middlewares`); 24-permission RBAC with intent-aware route middleware (`enforceRoutePermissions`); full 5-entity Admin UI; S3 + Sharp WebP; SMTP/Resend + RabbitMQ email worker; Prometheus + Sentry + W3C tracing + `/api/ready`; 59 Vitest tests.
- **Weaknesses:** Leftover branding from `learning-tracker` / `Catat Progress` / `fahmihidayah`; Playwright port mismatch (`5173` vs `3001`) + unimplemented E2E DB/email utils; broken `docker-compose.yml` (`target: migrator`, undefined `app-network`); stubbed `admin/settings.tsx`; broken dark mode (`next-themes` without provider); GTM loaded before consent; unused `eslint`/`prettier`/`pg` deps and nested lockfiles.
- **Pros:** Closest to a real production SaaS/CMS out of the box; strongest ops/observability and RBAC.
- **Cons:** Heavier optional infra (Redis, RabbitMQ); needs ~2–4 hours of cleanup before handing to a fresh team.
- **Detailed Plan:** See [react-router-todo.md](./react-router-todo.md).

### 2. `apps/fullstack-tanstack`
- **Strengths:** Cleanest, leanest single-stack TypeScript codebase; zero foreign branding or `TODO`s; passing `tsc --noEmit` and Playwright E2E; strong magic-byte upload validation, path-traversal protection, Lexical sanitization, and production env guards (`@t3-oss/env-core`).
- **Weaknesses:** No production server runtime adapter, no `start` script, no `Dockerfile`; Better Auth `/api/auth/*` bypasses server-function rate limiting; CSRF skips `POST /api/utils/test-email`; Drizzle migration drift (5 missing indexes); upload OOM & orphaned files on DB error/user delete; email-change lockout when verification is enabled; plaintext password emailed on admin create; SSR hydration mismatch on `id` locale + theme FOUC; Biome check currently failing on 3 items; no Categories/Media UI; narrow unit test scope.
- **Pros:** Best Day-1 developer experience; modern TanStack ecosystem; easiest to understand and extend.
- **Cons:** Not production-deployable until Nitro/Node server + Dockerfile are added; missing observability and S3.
- **Detailed Plan:** See [fullstack-tanstack-todo.md](./fullstack-tanstack-todo.md).

### 3. `apps/backend-fastapi` + `apps/frontend-tanstack`
- **Strengths:** Best Python backend architecture (`controller → service → repository`, Python 3.14, `mypy --strict` + `ty` + `ruff`, ≥90% pytest coverage on Postgres); Argon2id + Bcrypt auto-upgrade; timing-safe login; S3 + Local + Pillow WebP; clean TanStack Start BFF `HttpOnly` cookie auth; automated OpenAPI → TS client pipeline.
- **Weaknesses:** Mid-migration breakage across the seam — Docker build fails expecting old static SPA in `app/frontend`, `compose.yml` has no `frontend` service, `openapi.json` is stale, dead `items` CRUD breaks client regeneration and `items.spec.ts`. Unauthenticated `GET /api/v1/media/` and `GET /api/v1/media/{id}` leak file metadata & presigned S3 URLs. Confirmed bugs in `update_post` (cannot clear `category_id`), 403 → `/login` redirect, superuser seeing Delete Account tab, `recover_password` crashing without SMTP, and `DecompressionBombError` returning 500. Reusable 48h password reset tokens, plaintext password emailed, no rate limiting or security headers, zero frontend unit tests.
- **Pros:** Best choice when you need Python (AI/ML/data libraries) with strict typing and high backend test coverage.
- **Cons:** Dual runtime complexity; requires P0 stabilization before Docker, E2E, or SDK generation work cleanly.
- **Detailed Plans:** See [backend-fastapi-todo.md](./backend-fastapi-todo.md) and [frontend-tanstack-todo.md](./frontend-tanstack-todo.md).

### 4. `apps/backend-go`
- **Strengths:** Clean flat vertical-slice structure for newer domains (`user`, `category`, `post`, `media`, `email`); Argon2id + Bcrypt upgrade + timing-safe login; pure-Go S3 SigV4 without heavy SDK; full OpenTelemetry + Grafana/Prometheus/Jaeger/Loki stack; rich `Taskfile.yml` + Air hot reload.
- **Weaknesses:** Backend-only and incompatible with `frontend-tanstack` (`PATCH` vs `PUT /api/v1/posts/{id}`, `uint64` vs UUID user IDs, Swagger 2.0 vs OpenAPI 3.x, missing `/api/v1/items` & `/api/v1/private/users`). Guaranteed nil-pointer panic in `closeResources()` on shutdown with default config. `go test -short ./...` fails without Docker. Split architectural identity (`sqlx` + `ent`, dual unbounded DB pool, JWT + un-rate-limited legacy SCS cookie sessions with hardcoded `currID != 1`, triple `postgresstore` leak, legacy `book`/`author`, unused `elasticsearch` config). Fragile `git describe` in `Dockerfile`; spoofable `X-Forwarded-For` rate limiter; lossless-only WebP ignoring quality config; zero monorepo/CI integration.
- **Pros:** High performance, low memory footprint, strong OpenTelemetry foundation.
- **Cons:** Panics on shutdown by default; cannot drop in for FastAPI; heavy legacy `go8` starter baggage.
- **Detailed Plan:** See [backend-go-todo.md](./backend-go-todo.md).

---

## 4. Bottom-Line Selection Advice

- **Choose `apps/react-router`** if you want the **closest thing to a production SaaS/CMS starter today** (RBAC, S3, observability, background email worker, full 5-entity Admin UI) and can invest a couple hours in the P0 cleanup list.
- **Choose `apps/fullstack-tanstack`** if you want the **cleanest, most modern fullstack TypeScript DX** and are ready to add a production server runtime/Dockerfile and close the auth/migration gaps.
- **Choose `apps/backend-fastapi` + `apps/frontend-tanstack`** if you need a **Python backend** (ML/AI/data) — execute the P0 seam fixes first so Docker, OpenAPI SDK generation, and media auth are solid.
- **Hold off on `apps/backend-go`** unless you specifically need Go and are ready to first fix the shutdown panic, strip out the legacy `ent`/SCS baggage, and decide whether it should be standalone or OpenAPI-3-compatible with `frontend-tanstack`.
