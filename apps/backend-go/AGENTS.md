# Backend Agent Guide (`apps/backend-go`)

Go API service (`codeberg.org/gmhafiz/go8`) built with **Go 1.27**, **Chi (`chi/v5`)**, **PostgreSQL (`sqlx` + `pgx/v5`/`lib/pq` & `ent`)**, **Goose** migrations, **HS256 JWT + Argon2id/Bcrypt**, **Swaggo (Swagger/OpenAPI)**, **OpenTelemetry**, and **Taskfile / golangci-lint**.

---

## Directory Structure & Import Rules

```text
apps/backend-go/
├── cmd/
│   ├── go8/main.go               # API server entrypoint
│   ├── migrate/main.go           # Standalone Goose migration runner
│   ├── seed/main.go              # Idempotent admin seeder (ADMIN_EMAIL / ADMIN_PASSWORD)
│   └── route/main.go             # Prints all registered Chi routes
├── config/                       # envconfig structs + ValidateSecrets() guards (loads .env)
├── database/
│   ├── migrate.go                # Embeds migrations/*.sql via goose
│   └── migrations/               # Timestamped Goose SQL migrations (Up/Down)
├── ent/                          # Ent schemas & generated code (legacy starter domains)
└── internal/
    ├── server/
    │   ├── server.go             # Server lifecycle, DB/Redis/OTLP/CORS/global middleware
    │   ├── initDomains.go        # Wires all domains, auth middleware, rate limiters, routes
    │   └── docs/                 # Embedded Swagger UI & generated swagger.{json,yaml}
    ├── middleware/               # AuthenticateJWT, OptionalJWT, RequireSuperuser, RateLimiter, SecurityHeaders, Audit, Recovery
    ├── utility/
    │   ├── request/json.go       # DecodeJSON() with 1 MiB limit & DisallowUnknownFields
    │   ├── respond/              # respond.JSON(), respond.Error(), status helpers
    │   └── security/             # HS256 JWT (access & password_reset), Argon2id/Bcrypt + DummyHash
    └── domain/<feature>/         # Domain vertical slices (e.g. user/, category/, post/, media/, email/)
        ├── model.go              # DB structs (`db:`/`json:` tags), request & public response DTOs
        ├── repository.go         # Repository interface + postgresRepo (`sqlx` queries only)
        ├── service.go            # Business logic, validation, authorization, orchestration
        ├── handler.go            # Thin Chi handlers + RegisterHTTPEndPoints() + Swaggo comments
        └── <feature>_test.go     # Unit & httptest handler tests using fake/mock repositories
```

- **Reference modules:** Use `internal/domain/category/` or `internal/domain/post/` as the canonical CRUD template and `internal/domain/media/` for multipart upload/download, local/S3 storage backends, WebP conversion, and MIME hardening. (Legacy `go8` starter domains `author/`, `book/`, `authentication/` use nested subpackages or `ent`; prefer the flat `sqlx` vertical slice for new `/api/v1/*` features.)
- **Layer direction:** `handler.go` → `service.go` → `repository.go` → `model.go`. Keep SQL strictly inside `repository.go` behind a `Repository` interface so services and handlers stay unit-testable without a database.

---

## Hard Rules (Architecture, Security & Data)

1. **Return domain sentinel errors, never write HTTP responses, in services and repositories:**
   - Define sentinel errors (`ErrNotFound`, `ErrConflict`, `ErrInUse`, `ErrInvalid*`, etc.) in `repository.go` / `service.go` and map them to HTTP status codes in `handler.go` via `errors.Is` and `{"detail": "..."}` JSON responses (`respond.JSON`).
   - Never expose raw database or internal errors in HTTP 500 responses.
2. **SQL & `sqlx` conventions:**
   - Always pass `ctx` (`GetContext`, `SelectContext`, `ExecContext`) with parameterized `$1, $2, ...` placeholders — never interpolate user input into SQL.
   - Translate `sql.ErrNoRows` → `ErrNotFound` and PostgreSQL unique/FK violations (`23505`, `23503`) → domain errors (`ErrConflict`, `ErrInUse`, etc.) in the repository.
   - Escape `\`, `%`, and `_` when building `LIKE`/`ILIKE` patterns from user input (`ESCAPE '\'`), and initialize empty result slices (`[]T{}`) so JSON encodes `[]` rather than `null`.
   - If modifying `ent/schema/`, regenerate `ent/gen/` via `task generate`.
3. **Chi handler & OpenAPI conventions:**
   - Register routes in `RegisterHTTPEndPoints(router *chi.Mux, ...)` under `/api/v1/<resource>` and wire them in `internal/server/initDomains.go`.
   - Always decode JSON request bodies with `request.DecodeJSON(w, r, &req)` (enforces 1 MiB cap, `DisallowUnknownFields`, and single JSON value).
   - Apply bounded pagination (`skip >= 0`, `1 <= limit <= 100`, default `100`) and attach auth/rate-limit middleware (`authMW`, `optionalAuthMW`, `superuserMW`, `authRateLimiter`) at the route/group level.
   - Annotate every endpoint with Swaggo comments (`@Summary`, `@Tags`, `@Router`, `@Security BearerAuth`, etc.) and keep `internal/server/docs/` in sync via `task swagger`.
4. **Security & resource limits:**
   - Every JWT (`internal/utility/security/jwt.go`) must enforce HS256 and validate its `type` claim (`access` vs `password_reset`).
   - Verify passwords via `security.VerifyAndUpdatePassword` (Argon2id with transparent bcrypt upgrade) and call `security.VerifyDummy` on unknown-email login to mitigate user-enumeration timing attacks.
   - Never read unbounded upload bodies — enforce `http.MaxBytesReader` and bounded reads (`readBounded`), and serve downloads with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment` for active MIME types (`text/html`, `image/svg+xml`, JS/XML).
   - Render HTML emails via the embedded auto-escaping `html/template` bundle in `internal/domain/email/service.go`, and send non-critical emails asynchronously with `SendAsync`.
   - Do not bypass `config.Auth.ValidateSecrets` or `config.Admin.ValidateSecrets` outside `development`/`test`.

---

## Adding a New Feature Checklist

1. Create `internal/domain/<feature>/` with `model.go`, `repository.go`, `service.go`, `handler.go`, and `<feature>_test.go`.
2. Wire the repository, service, and `RegisterHTTPEndPoints` in `internal/server/initDomains.go`.
3. Create and run a Goose SQL migration under `database/migrations/` (auto-embedded by `database/migrate.go`):
   ```bash
   task migrate:create NAME=create_<feature>_table
   task migrate
   ```
4. Add Swaggo annotations to handlers and regenerate Swagger docs:
   ```bash
   task swagger
   ```
5. Add unit and `httptest` handler tests in `internal/domain/<feature>/<feature>_test.go`.

---

## Verification

Run inside `apps/backend-go` before finishing changes:

```bash
go vet ./...                 # static analysis
go test -short ./...         # fast unit test suite (no Docker required)
task lint                    # golangci-lint run (if installed)
task test                    # full suite including integration tests
```
