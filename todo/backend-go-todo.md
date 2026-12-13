# Improvement Plan: `apps/backend-go`

> **Current Readiness Rank:** #4 (4.8 / 10 — backend-only, not drop-in compatible with `frontend-tanstack`)  
> **Strength:** Clean flat vertical-slice structure for newer domains (`user`, `category`, `post`, `media`, `email`), Argon2id + Bcrypt upgrade, pure-Go S3 SigV4, full OpenTelemetry + Grafana/Prometheus/Jaeger/Loki observability stack, and comprehensive `Taskfile.yml`.  
> **Primary Goal:** Fix the guaranteed shutdown panic and broken `-short` tests, prune legacy `go8` starter baggage (`ent`, SCS sessions, `book`/`author`, `elasticsearch`), harden auth/rate-limiting, and decide on `frontend-tanstack` OpenAPI 3.x parity.

---

## P0 — Critical Runtime, Test & Build Fixes

### 1. Fix Guaranteed Nil-Pointer Panic on Graceful Shutdown
- **File:** `apps/backend-go/internal/server/server.go` (lines 496–503)
- **Problem:** `closeResources()` unconditionally calls `s.cluster.Shutdown(ctx)`, `s.cache.Shutdown(ctx)`, and `defer s.otlp.Cancel()`. Under default config (`REDIS_ENABLE=false`, `OTEL_ENABLE=false`), all three fields are `nil`, causing a guaranteed panic on `SIGINT`/`SIGTERM`.
- **Instructions:**
  1. Guard each teardown call with a nil check (`if s.cluster != nil`, `if s.cache != nil`, `if s.otlp != nil`, `if s.sessionCloser != nil`).
  2. Add a unit test in `internal/server/server_test.go` that constructs a server with default disabled Redis/OTel config and calls `closeResources()` to prevent regression.

### 2. Fix Triple `postgresstore` Instantiation & Unbounded Second DB Pool
- **File:** `apps/backend-go/internal/server/server.go` (lines 213–224, 352–365)
- **Problem:**
  - `postgresstore.New(s.sqlx.DB)` is called twice (`Store`, `CtxStore`) and `postgresstore.NewWithCleanupInterval` a third time (`sessionCloser`), leaking cleanup goroutines on the first two instances.
  - `newEnt()` opens a second `*sql.DB` pool without setting `MaxOpenConns`, `MaxIdleConns`, or `ConnMaxLifetime`, and swallows `otelsql.Register` / `sql.Open` errors instead of failing fast.
- **Instructions:**
  1. Instantiate a single `postgresstore` instance (or remove it entirely if pruning legacy SCS cookie sessions in Item #5).
  2. If `ent` is kept, reuse the configured `*sql.DB` pool (or apply `cfg.Database` pool limits) and return/fail on initialization errors.

### 3. Fix Broken `go test -short ./...`
- **Files:**
  - `apps/backend-go/internal/domain/authentication/integration_test.go` (lines 45–50)
  - `apps/backend-go/internal/domain/author/repository/postgres_test.go`
  - `apps/backend-go/internal/domain/book/repository/postgres_test.go`
- **Problem:** Running `go test -short ./...` (as documented in `AGENTS.md:91` and `Taskfile.yml:122`) fails without Docker because all 3 `TestMain` functions unconditionally dial Docker via `ory/dockertest/v3`.
- **Instructions:**
  1. Move Docker-dependent test files behind `//go:build integration` build tags (recommended), **or** parse flags (`flag.Parse()`) and skip Docker setup in `TestMain` when `testing.Short()` is true.
  2. Verify `go test -short -race ./...` passes with zero Docker daemon running.

### 4. Fix Fragile `Dockerfile` Build
- **File:** `apps/backend-go/Dockerfile` (line 15)
- **Problem:** `RUN go build -ldflags="-X main.Version=$(git describe --abbrev=0 --tags)-..."` fails when building from `apps/backend-go/` (where `.git` doesn't exist—it's at the monorepo root) or in shallow clones without tags.
- **Instructions:** Replace the inline `git describe` command with `ARG VERSION=dev` and `-ldflags="-X main.Version=${VERSION}"`, passing `--build-arg VERSION=...` from CI or `Taskfile.yml`.

---

## P1 — Prune Split Architecture & Harden Security

### 5. Resolve Split Architectural Identity (Prune Legacy `go8` Baggage)
- **Files:**
  - `apps/backend-go/ent/` & `internal/domain/{authentication,author,book}/`
  - `apps/backend-go/config/elasticsearch.go` & `config/config.go` (lines 19, 40)
  - `apps/backend-go/internal/middleware/audit.go` (lines 47–53)
  - `apps/backend-go/internal/server/server.go` (line 242)
- **Problem:** The codebase currently carries two competing ORMs (`sqlx` + `ent`), two competing auth systems (JWT + un-rate-limited legacy SCS cookie sessions with hardcoded `currID != 1` superuser check in `authentication/handler.go:168`, raw DB error leaks in `Register`, and mismatched `minPasswordLength = 13`), legacy `book`/`author` domains, unused `elasticsearch` config, `middleware.Audit` always logging `ActorID = 0` for JWT users, and global `middleware.JSON` setting `Content-Type: application/json` before routing.
- **Instructions:**
  1. **Recommended:** Remove `ent`, `authentication/`, `author/`, `book/`, and `config/elasticsearch.go` so `backend-go` becomes a single, clean **`Chi v5 + sqlx + Goose + JWT`** starter.
  2. If legacy `authentication/` must remain temporarily, gate it behind an explicit feature flag (off by default), apply rate limiting, fix `ForceLogout` to check `is_superuser` instead of `currID != 1`, and sanitize DB errors.
  3. Update `middleware.Audit` to read the JWT user ID from context, and apply `middleware.JSON` only on JSON route groups (not globally before `/swagger/` and media downloads).

### 6. Harden Rate Limiting & Password Reset Tokens
- **Files:**
  - `apps/backend-go/internal/middleware/ratelimit.go` (lines 81–93)
  - `apps/backend-go/internal/domain/user/service.go` (lines 151–173)
- **Problem:**
  - `clientIP()` unconditionally trusts the leftmost `X-Forwarded-For` header (trivially spoofable by any client), lacks `Retry-After` headers, and is in-memory only.
  - Password reset JWTs remain valid for 48 hours even after use.
- **Instructions:**
  1. Add `TRUSTED_PROXIES` CIDR config; only parse `X-Forwarded-For` when `r.RemoteAddr` is in a trusted proxy CIDR. Emit `Retry-After` headers on `429` responses, and optionally back the limiter with the already-wired Redis client.
  2. Bind password reset JWTs to a hash fingerprint of `user.HashedPassword` (or store single-use token hashes in Postgres) so tokens self-invalidate immediately upon password reset.

### 7. Fix Silent No-Op WebP Quality Settings
- **File:** `apps/backend-go/internal/domain/media/image.go` (lines 45–62)
- **Problem:** `ConvertToWebP` ignores `MEDIA_WEBP_QUALITY` and `ConvertWebPRequest.{Quality,Lossless}` because `nativewebp.Encode` only supports lossless encoding.
- **Instructions:** Either document clearly that Go WebP conversion is lossless-only (removing misleading `Quality`/`Lossless` config fields), or integrate a lossy WebP encoder (e.g., `chai2010/webp` or `bimg`/libvips) if lossy compression is required.

---

## P2 — `frontend-tanstack` Compatibility, Monorepo Wiring & Testing

### 8. Decide on `frontend-tanstack` Drop-In Compatibility
- **Files:**
  - `apps/backend-go/internal/domain/post/handler.go` (line 46)
  - `apps/backend-go/internal/domain/user/model.go` (line 22)
  - `apps/backend-go/internal/server/initDomains.go` (lines 70–88)
- **Problem:** Currently incompatible with `frontend-tanstack`:
  1. `PATCH /api/v1/posts/{id}` vs frontend's `PUT` (`405 Method Not Allowed`).
  2. `users.id` is `BIGSERIAL` (`uint64`) vs frontend's UUID string types.
  3. Emits Swagger 2.0 (`swaggo/swag`) instead of OpenAPI 3.x expected by `@hey-api/openapi-ts`.
- **Instructions (if drop-in FastAPI replacement is a goal):**
  1. Register `PUT /api/v1/posts/{id}` alongside `PATCH` in `post/handler.go`.
  2. Migrate `users.id` to `UUID` (or adopt a consistent UUID migration across all tables).
  3. Upgrade OpenAPI generation to OpenAPI 3.x (e.g., `swag v2`, `huma`, or `ogen`) served at `/api/v1/openapi.json` in dev.
  4. *(If standalone API only)* Document explicitly in `apps/backend-go/README.md` that it is a standalone Go API starter, not a drop-in swap for `frontend-tanstack`.

### 9. Wire into Monorepo, CI & Add Real Postgres Repository Tests
- **Files:**
  - Root `package.json`, `turbo.json`, `.github/workflows/`
  - `apps/backend-go/internal/domain/{user,category,post,media}/`
  - `apps/backend-go/e2e/main.go`
- **Instructions:**
  1. Add `.github/workflows/test-backend-go.yml` running `go vet ./...`, `go test -short -race ./...`, and `golangci-lint run`.
  2. Add real PostgreSQL repository integration tests (`//go:build integration`) for `user`, `category`, `post`, and `media` (currently only tested against in-memory fakes, with 55.4% total statement coverage).
  3. Update `e2e/main.go` to test the actual `/api/v1/{login,users,categories,posts,media}` flows and exit non-zero on assertion failures instead of only logging them.

---

## Architectural Advice
- **Pick one architecture and delete the other:** The single biggest upgrade you can make to `apps/backend-go` is deleting the legacy `ent` + SCS + `book`/`author` code from the original `go8` template. Your newer `sqlx` vertical slices (`user`, `category`, `post`, `media`, `email`) are already much cleaner and easier to maintain.
- **Keep the OpenTelemetry + `Taskfile.yml` foundation:** The OTel setup (`logger/withTrace.go`, `third_party/otlp`, `docker-compose-infra.yml`) is genuinely strong—once the shutdown panic and legacy debt are removed, this will be a very solid Go API starter.
