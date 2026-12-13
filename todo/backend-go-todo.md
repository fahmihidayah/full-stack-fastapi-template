# Improvement Plan: `apps/backend-go`

> **Status:** Major FastAPI-parity & stability refactor completed.  
> **Updated Readiness Estimate:** ~7.5 / 10 (up from 4.8 / 10 — clean `Chi v5 + sqlx + Goose + JWT + Huma v2 OpenAPI 3.1` architecture, UUID-native, passing `go vet` & `go test -short -race ./...`).  
> **Primary Remaining Goal:** Raise real Postgres test coverage, add refresh token revocation, resolve lossless-only WebP options, clean up unused `internal/utility/*` leftovers, and run `frontend-tanstack`'s Playwright suite against `backend-go`.

---

## Completed ✅

- [x] **Fixed shutdown nil-pointer panics** in `internal/server/server.go` (`closeResources` + `TestCloseResources_NilSafe`).
- [x] **Pruned legacy `go8` starter debt:** Removed `ent/`, `authentication/` (SCS cookie sessions), `third_party/postgresstore/`, `author/`, `book/`, `config/elasticsearch.go`, `config/cookie.go`, and Swagger 2.0 `docs/`.
- [x] **Migrated schema & domains to UUID:** Replaced 9 legacy SQL files with 4 clean UUID-native migrations (`users`, `categories`, `posts`, `media`); updated `users.id`, `posts.author_id`, `media.owner_id`, JWT `sub`, middleware, and seeder to `uuid.UUID`.
- [x] **Aligned API routes & payloads with `backend-fastapi`:**
  - Registered `PUT /api/v1/posts/{id}` (alongside `PATCH`) + `NullableUUID` so `{"category_id": null}` clears a post's category.
  - Added dev-only `POST /api/v1/private/users/` for E2E provisioning.
  - Removed `omitempty` from nullable JSON response fields so `null` serializes identically to FastAPI.
  - Added trailing-slash & non-trailing-slash aliases across `/api/v1/{users,posts,categories,media,utils}`.
  - Wired `SELECT 1` DB check into `GET /api/v1/utils/health-check/`.
  - Wired `MediaCleaner` so deleting a user removes their stored media files.
- [x] **Hardened auth, media & rate limiting:**
  - Made password reset tokens single-use via password-hash fingerprint (`pwf`).
  - Implemented short-lived access tokens (`30m`) + opaque refresh token rotation (`refresh_tokens` table, `POST /api/v1/login/refresh`, `POST /api/v1/logout`), family revocation on reuse detection, and full user revocation on password change/reset/deactivation.
  - Required `authMW` on `GET /api/v1/media/` and `GET /api/v1/media/{id}` (owner/superuser scoped).
  - Restricted `X-Forwarded-For` trust to `AUTH_TRUSTED_PROXIES` CIDRs, added `Retry-After` headers, and added `RedisRateLimitStore` (atomic Lua fixed-window) with automatic in-memory fallback when `REDIS_ENABLE=true`.
- [x] **Upgraded structured logging:** Added `slog` text/JSON handler (`API_LOG_LEVEL`, `API_LOG_FORMAT`), `X-Request-ID` propagation, status-scaled `RequestLogger`, structured panic recovery, and `slog.ErrorContext` on every `5xx` handler path.
- [x] **Added Huma v2 OpenAPI 3.1 + Monorepo/CI wiring:** `/api/v1/openapi.json` (with FastAPI-parity `{"detail": "..."}` `DetailError` schema + dual `application/x-www-form-urlencoded` / `application/json` on `/api/v1/login/access-token`) + Scalar `/docs` + `cmd/openapi/main.go` + `scripts/generate-client-go.sh` + `compose.go.yml` + `.github/workflows/test-backend-go.yml` + fixed `Dockerfile` (`ARG VERSION=dev`, `-buildvcs=false`) + fixed `go test -short -race ./...`.
- [x] **API polish & dead-code cleanup:** Removed misleading no-op `MEDIA_WEBP_QUALITY` / `ConvertWebPRequest.{Quality,Lossless}` (explicitly documented pure-Go lossless WebP preserving `CGO_ENABLED=0`), pruned unused legacy packages (`internal/utility/{csrf,filter,param,time,validate}`, `third_party/validate`, `third_party/database/sql.go`), and ran `go mod tidy`.

---

## Remaining Parts That Need Improvement

### P1 — Testing, Coverage & Drop-In E2E Verification

#### 1. Add Real PostgreSQL Repository Integration Tests (Target ≥ 80% Coverage)
- **Current State:** Unit tests pass cleanly without Docker, but repository SQL queries for `user` (35.1%), `category` (47.2%), `post` (56.5%), `media` (62.7%), `email` (29.0%), and `server` (23.6%) are only exercised via in-memory fakes.
- **Files:** `apps/backend-go/internal/domain/{user,category,post,media}/*_integration_test.go`, `.github/workflows/test-backend-go.yml`
- **Instructions:**
  1. Add `//go:build integration` tests running against a real PostgreSQL 18 instance (applying embedded Goose migrations first) covering:
     - `user`: unique email constraint (`409`), case-insensitive lookup, password update, cascade delete.
     - `category`: unique name/slug (`409`), `ON DELETE RESTRICT` (`409`) when referenced by a post.
     - `post`: `ILIKE` search with `%`/`_` wildcard escaping, `category_id: null` clearing, draft/published visibility matrix, author join.
     - `media`: owner-scoped listing, MIME prefix filtering, `ListKeysByOwner`.
  2. Add a Postgres service container job to `.github/workflows/test-backend-go.yml` running `go test -tags=integration -race ./...`.

#### 2. Run `frontend-tanstack` Playwright E2E Suite Against `backend-go`
- **Files:** `scripts/generate-client-go.sh`, `compose.go.yml`, `apps/frontend-tanstack/tests/`
- **Problem:** `frontend-tanstack` still has dead `items` files (`src/features/items/`, `tests/items.spec.ts`) from before FastAPI dropped `items`. Until those are removed, `bun run generate-client:go` cannot replace `src/client/` cleanly.
- **Instructions:**
  1. Complete P0 Item #1 in [frontend-tanstack-todo.md](./frontend-tanstack-todo.md) (remove dead `items`).
  2. Run `bun run generate-client:go` and verify `frontend-tanstack` builds with zero TypeScript errors.
  3. Run `frontend-tanstack`'s Playwright suite (`login`, `sign-up`, `reset-password`, `user-settings`, `admin`, `posts`) against `backend-go` + Mailpit + Postgres and add this as a CI parity job.
