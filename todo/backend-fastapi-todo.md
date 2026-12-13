# Improvement Plan: `apps/backend-fastapi`

> **Current Readiness Rank:** #3 paired with `frontend-tanstack` (6.5 / 10 paired; 8.5 / 10 backend-only)  
> **Strength:** Best Python backend engineering in the repo (Python 3.14, `mypy --strict` + `ty` + `ruff`, clean `controller → service → repository` layering, Argon2id + Bcrypt upgrade, S3 + Local + Pillow WebP, ≥90% CI-enforced pytest coverage on Postgres).  
> **Primary Goal:** Decouple from the stale static SPA mount after `frontend-tanstack`'s SSR migration, close the unauthenticated media metadata leak, fix confirmed service/image bugs, and harden auth/ops for production.  
> **Paired Guide:** See [frontend-tanstack-todo.md](./frontend-tanstack-todo.md) for the frontend side of shared seam fixes.

---

## P0 — Critical Security, Docker & Bug Fixes

### 1. Lock Down Unauthenticated Media Listing & Metadata Endpoints
- **File:** `apps/backend-fastapi/app/media/controller.py` (lines 96–119)
- **Problem:** `GET /api/v1/media/` and `GET /api/v1/media/{id}` do **not** require `CurrentUser`. Any anonymous caller can enumerate all uploaded files, read metadata and `owner_id`s, and trigger presigned S3 URL generation (`app/media/storage.py:208-212`).
- **Instructions:**
  1. Add `current_user: CurrentUser` dependency to `list_media` and `get_media`.
  2. In `list_media` and `get_media`, scope results to `owner_id == current_user.id` unless `current_user.is_superuser` is `True`.
  3. Keep `GET /api/v1/media/{id}/file` public only if needed for published post embeds (or restrict it to owner / superuser / media referenced by a published post).
  4. Update `tests/api/routes/test_media.py` to assert `401` for anonymous callers and `403`/`404` for non-owners.

### 2. Decouple Dockerfile & `app/main.py` from Stale Static SPA Build
- **Files:**
  - `apps/backend-fastapi/Dockerfile` (line 54)
  - `apps/backend-fastapi/app/main.py` (lines 17, 66)
  - `apps/backend-fastapi/app/frontend/` (stale SPA assets)
  - Root `compose.yml` & `compose.override.yml`
- **Problem:** `Dockerfile` runs `COPY --from=frontend-build /app/apps/backend-fastapi/app/frontend ...`, which fails because `frontend-tanstack` now uses TanStack Start SSR (`dist/`) instead of outputting a static SPA into `backend-fastapi/app/frontend`. Meanwhile, `app.frontend("/", directory=FRONTEND_DIR)` serves stale pre-migration assets (including deleted `items` bundles).
- **Instructions:**
  1. Remove the `frontend-build` stage and `COPY --from=frontend-build` from `apps/backend-fastapi/Dockerfile` so the backend image builds cleanly as a pure API service.
  2. Remove `app.frontend("/", directory=FRONTEND_DIR)` from `app/main.py` and delete the stale `apps/backend-fastapi/app/frontend/` directory.
  3. Coordinate with [frontend-tanstack-todo.md](./frontend-tanstack-todo.md) to add a dedicated `frontend` SSR service in `compose.yml` / `compose.override.yml` routed by Traefik.

### 3. Fix Confirmed Backend Bugs
- **Bug A — Cannot clear `category_id` on post update (`app/post/service.py:181-185`):**
  - *Problem:* `{k: v for k, v in post_in.model_dump(exclude_unset=True).items() if v is not None}` strips explicit `None` values, making it impossible to unassign a category via `PUT /api/v1/posts/{id}` with `{"category_id": null}`.
  - *Fix:* Use `post_in.model_dump(exclude_unset=True)` directly and only skip `None` for non-nullable fields (e.g., `title`, `content`, `status`), preserving explicit `category_id: None`.
- **Bug B — Uncaught `ConfigurationError` in `recover_password` (`app/user/service.py:128-143`):**
  - *Problem:* Unlike `create_user`, `recover_password` schedules `send_email` without checking `if settings.emails_enabled`, crashing the background task when SMTP is not configured.
  - *Fix:* Guard `background_tasks.add_task(...)` with `if settings.emails_enabled:` and log a warning when disabled.
- **Bug C — Pillow `DecompressionBombError` returns 500 (`app/media/image.py:27, 73`):**
  - *Problem:* Only catches `(UnidentifiedImageError, OSError)`, not `Image.DecompressionBombError`.
  - *Fix:* Catch `(UnidentifiedImageError, OSError, Image.DecompressionBombError)` and raise `ImageConversionError` (HTTP 400).

---

## P1 — Auth Hardening & Production Security

### 4. Make Password Reset Tokens Single-Use
- **File:** `apps/backend-fastapi/app/core/security.py` (lines 41–67) & `app/user/service.py`
- **Problem:** Password reset JWTs remain valid for 48 hours even after being used once.
- **Instructions:** Include a short SHA-256 fingerprint of `user.hashed_password` (e.g., `"pwf": sha256(hashed_password)[:16]`) inside the reset JWT claims and verify it matches on `reset_password`. Changing the password immediately invalidates all prior reset tokens with zero extra DB tables.

### 5. Stop Emailing Plaintext Passwords on User Creation
- **File:** `apps/backend-fastapi/app/user/service.py` (lines 203–213)
- **Problem:** `create_user` emails the plaintext password via `generate_new_account_email`.
- **Instructions:** Replace plaintext password emailing with a welcome email containing a one-time password-reset/setup link (reusing `create_password_reset_token`).

### 6. Add Refresh Token Rotation & Short-Lived Access Tokens
- **Files:** `apps/backend-fastapi/app/core/config.py` (line 30), `app/core/security.py`, `app/user/controller.py`
- **Problem:** Access tokens live for 8 days (`ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 8`) with no refresh mechanism and no revocation on logout or password change.
- **Instructions:**
  1. Reduce access token TTL to 15–30 minutes.
  2. Add a `refresh_tokens` table (storing hashed token, `user_id`, `expires_at`, `revoked_at`) + `POST /api/v1/login/refresh` and `POST /api/v1/logout` endpoints with rotation and reuse detection.
  3. Revoke all active refresh tokens when a user changes/resets their password or is deactivated.

### 7. Add Rate Limiting & Security Headers
- **File:** `apps/backend-fastapi/app/main.py`
- **Problem:** Login, signup, password recovery, and media upload endpoints have no rate limiting, and FastAPI sets no security response headers (`HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
- **Instructions:**
  1. Add rate limiting via `slowapi` (or Traefik `rateLimit` middleware in `compose.yml`) on `/api/v1/login/access-token`, `/api/v1/users/signup`, `/api/v1/password-recovery/*`, and `POST /api/v1/media/`.
  2. Add a lightweight Starlette middleware in `app/main.py` injecting standard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Strict-Transport-Security` outside development).

---

## P2 — Observability & Test Completeness

### 8. Upgrade Observability & Health Checks
- **Files:** `apps/backend-fastapi/app/main.py`, `app/email/controller.py` (lines 29–33)
- **Instructions:**
  1. Add structured JSON logging (`structlog` or `python-json-logger`) with a request-ID middleware (`X-Request-ID` propagation).
  2. Split health checks into `/api/v1/utils/health/live` (process alive) and `/api/v1/utils/health/ready` (DB `SELECT 1` + optional S3 connectivity).

### 9. Fill Remaining Backend Test Gaps
- **Directory:** `apps/backend-fastapi/tests/api/routes/`
- **Instructions:**
  1. Add dedicated `tests/api/routes/test_categories.py` covering list, create, update, delete, slug uniqueness, superuser permissions, and FK restrict behavior when posts reference a category.
  2. Add `tests/api/routes/test_utils.py` covering `/health-check/` and `/test-email/` (including SMTP-disabled behavior).
  3. Add regression tests for Bug A (`category_id: None` on `PUT /posts/{id}`), Bug B (`recover_password` with SMTP disabled), Bug C (`DecompressionBombError` → 400), and authenticated `GET /media/`.

---

## Architectural Advice
- **Keep `backend-fastapi` strictly API-only:** Now that `frontend-tanstack` is a full TanStack Start SSR app, never go back to bundling static frontend assets inside the Python container.
- **Keep the OpenAPI contract as the single source of truth:** After every backend schema/route change, run `bash scripts/generate-client.sh` (and enforce it in CI with `git diff --exit-code apps/frontend-tanstack/openapi.json apps/frontend-tanstack/src/client/`).
