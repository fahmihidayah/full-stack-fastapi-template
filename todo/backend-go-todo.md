# Improvement Plan: `apps/backend-go`

> **Status:** All P0, P1, and P2 improvements completed! ✅  
> **Updated Readiness Estimate:** ~8.3 / 10 (up from 4.8 / 10 — clean `Chi v5 + sqlx + Goose + JWT + Refresh Rotation + Huma v2 OpenAPI 3.1` architecture, UUID-native, real Postgres integration tests, Redis-backed rate limiting, structured `slog` + OTel, and verified zero-error `frontend-tanstack` SDK build parity).

---

## Completed ✅

### P0 — Stability, Legacy Cleanup & UUID Parity
- [x] **Fixed shutdown nil-pointer panics** in `internal/server/server.go` (`closeResources` + `TestCloseResources_NilSafe`).
- [x] **Pruned legacy `go8` starter debt:** Removed `ent/`, `authentication/` (SCS cookie sessions), `third_party/postgresstore/`, `author/`, `book/`, `config/elasticsearch.go`, `config/cookie.go`, Swagger 2.0 `docs/`, unused `internal/utility/{csrf,filter,param,time,validate}`, `third_party/validate`, and `third_party/database/sql.go`, and tidied `go.mod`.
- [x] **Migrated schema & domains to UUID:** Replaced 9 legacy SQL files with 5 clean UUID-native migrations (`users`, `categories`, `posts`, `media`, `refresh_tokens`); updated `users.id`, `posts.author_id`, `media.owner_id`, JWT `sub`, middleware, and seeder to `uuid.UUID`.
- [x] **Aligned API routes & payloads with `backend-fastapi`:**
  - Registered `PUT /api/v1/posts/{id}` (alongside `PATCH`) + `NullableUUID` so `{"category_id": null}` clears a post's category.
  - Added dev-only `POST /api/v1/private/users/` for E2E provisioning.
  - Removed `omitempty` from nullable JSON response fields so `null` serializes identically to FastAPI.
  - Added trailing-slash & non-trailing-slash aliases across `/api/v1/{users,posts,categories,media,utils}`.
  - Wired `SELECT 1` DB check into `GET /api/v1/utils/health-check/`.
  - Wired `MediaCleaner` so deleting a user removes their stored media files.

### P1 — Testing & Fullstack Parity Proof
- [x] **Real PostgreSQL repository integration tests (`//go:build integration`):**
  - Added `internal/testutil/postgres.go` and real Postgres 18 tests across `internal/domain/{user,category,post,media}/repository_integration_test.go` covering unique constraints (`409`), `ON DELETE RESTRICT` (`ErrInUse`), `ILIKE` wildcard escaping (`%`/`_`), `category_id: null` clearing, draft/published visibility, owner-scoped media queries, cascade deletes, and `refresh_tokens` atomic rotation + family revocation.
  - Wired `integration-backend-go` (Postgres 18 service container) into `.github/workflows/test-backend-go.yml`.
- [x] **`frontend-tanstack` SDK & Build Parity Proof:**
  - Removed dead `items` files (`src/routes/admin/items.tsx`, `src/features/items/`, `tests/items.spec.ts`, sidebar link) from `apps/frontend-tanstack`.
  - Aligned Huma v2 OpenAPI 3.1 schemas (`Body_login_login_access_token`, `PostStatus`, non-nullable `*Public.data` arrays, nullable optional request fields, `DetailError` JSON shape) so `bun run generate-client` from `backend-go` compiles `apps/frontend-tanstack` with **zero TypeScript or Vite errors**.
  - Wired `frontend-sdk-parity` job into `.github/workflows/test-backend-go.yml`.

### P2 — Security, Auth Lifecycle, Observability & API Polish
- [x] **Short-lived access tokens & opaque refresh token rotation:** `AUTH_ACCESS_TOKEN_EXPIRE=30m`, `AUTH_REFRESH_TOKEN_EXPIRE=168h`, `refresh_tokens` table, `POST /api/v1/login/refresh` (atomic rotation + family revocation on reuse detection), `POST /api/v1/logout`, and full user revocation on password change/reset/deactivation/delete.
- [x] **Single-use password reset tokens:** Bound via password-hash fingerprint (`pwf`).
- [x] **Authenticated media metadata endpoints:** Required `authMW` on `GET /api/v1/media/` and `GET /api/v1/media/{id}` (owner/superuser scoped).
- [x] **Distributed rate limiting:** `RateLimitStore` interface with `RedisRateLimitStore` (atomic Lua fixed-window, auto-enabled when `REDIS_ENABLE=true` with in-memory fallback), `AUTH_TRUSTED_PROXIES` CIDR validation, and `Retry-After` headers.
- [x] **Structured logging & correlation:** `slog` text/JSON handler (`API_LOG_LEVEL`, `API_LOG_FORMAT`), `X-Request-ID` propagation, status-scaled `RequestLogger`, structured panic recovery, and `slog.ErrorContext` on all `5xx` handler paths.
- [x] **OpenAPI 3.1, WebP contract & Docker/Compose:** Scalar `/docs`, `/api/v1/openapi.json` (with `DetailError` + dual form/JSON login docs), pure-Go lossless WebP contract (`CGO_ENABLED=0`), `Dockerfile` (`ARG VERSION=dev`, `-buildvcs=false`), `compose.go.yml`, and `scripts/generate-client-go.sh`.

---

## Optional Next Steps
- Run the live Playwright E2E suite (`apps/frontend-tanstack/tests/*.spec.ts`) against `backend-go` + Mailpit + Postgres in CI as a nightly/PR fullstack browser gate.
- Update `apps/frontend-tanstack` BFF (`src/server/api-client.ts`) to optionally adopt `POST /api/v1/login/refresh` + `POST /api/v1/logout` if you want automatic silent access-token refresh in the browser.
