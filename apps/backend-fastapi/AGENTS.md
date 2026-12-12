# Backend Agent Guide (`apps/backend-fastapi`)

FastAPI API service built with **Python 3.14**, **FastAPI**, **SQLModel**, **PostgreSQL (`psycopg`)**, **Alembic**, **Pydantic v2**, **PyJWT**, **pwdlib (Argon2id/Bcrypt)**, and **uv / Ruff / mypy / ty**.

---

## Directory Structure & Import Rules

```text
app/
├── main.py                  # FastAPI app, global AppError handler, CORS, router registration
├── core/
│   ├── config.py            # Pydantic BaseSettings (loads root .env relative to __file__)
│   ├── db.py                # Engine, get_db() session generator, init_db(), model imports
│   ├── deps.py              # SessionDep, CurrentUser, SkipParam, LimitParam, auth guards
│   ├── exceptions.py        # Domain AppError hierarchy mapped to HTTP responses in main.py
│   ├── schemas.py           # Shared schemas (Message) & get_datetime_utc()
│   └── security.py          # JWT (access & password_reset with type claim) & password hashing
├── <feature>/               # Domain vertical slices (e.g. user/, category/, post/, media/, email/)
│   ├── model.py             # SQLModel table + *Base, *Create, *Update, *Public, *ListPublic
│   ├── repository.py        # Data-access layer (SQLModel queries only)
│   ├── service.py           # Business logic, authorization, orchestration
│   └── controller.py        # Thin APIRouter endpoints + *ServiceDep DI factory
└── alembic/
    ├── env.py               # Imports all SQLModel table models for autogenerate
    └── versions/            # Database migrations
```

- **Reference modules:** Use `app/category/` or `app/post/` as the canonical CRUD template and `app/media/` for file upload/streaming, storage backends, and MIME hardening.
- **Layer direction:** `controller.py` → `service.py` → `repository.py` → `model.py`. Do not call `session` directly from controllers or services (always go through the repository).

---

## Hard Rules (Architecture, Security & Data)

1. **Raise domain exceptions, never `HTTPException`, in services and deps:**
   - Use `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `PayloadTooLargeError`, or `ConfigurationError` from `app.core.exceptions`.
   - `app/main.py` translates `AppError` into JSON HTTP responses automatically.
2. **SQLModel conventions:**
   - Use `session.exec(select(...))` and `session.get(Model, id)` — never `session.execute(...)` or `session.query(...)`.
   - Use `Model.model_validate(...)` for creates and `db_obj.sqlmodel_update(data.model_dump(exclude_unset=True))` for partial updates.
   - Catch `sqlalchemy.exc.IntegrityError`, call `repo.rollback()`, and raise `ConflictError` / `BadRequestError` on unique constraint races.
   - Escape `%`, `_`, and `\` when building SQL `LIKE` patterns from user input (`escape="\\"`).
3. **FastAPI controller conventions:**
   - Define `prefix` and `tags` on the `APIRouter` itself (never omit `tags` — OpenAPI operation IDs use `route.tags[0]`).
   - Use `Annotated[..., Depends(...)]` aliases (`SessionDep`, `CurrentUser`, `*ServiceDep`) and bounded pagination (`skip: SkipParam = 0, limit: LimitParam = 100`).
   - Prefer concrete return types (`-> CategoriesPublic`, `-> Message`); use `response_model=...` only when filtering an ORM model to a public schema (e.g., `User` → `UserPublic`).
   - Use sync `def` endpoints for blocking DB/storage/SMTP work (FastAPI runs them in a threadpool); use `async def` only when all awaited I/O is non-blocking.
   - Offload non-critical side effects (e.g., sending emails) to `BackgroundTasks`.
4. **Security & resource limits:**
   - Every JWT must include and validate a `"type"` claim (`access` vs `password_reset`); `TokenPayload.sub` must stay `uuid.UUID`.
   - Never call unbounded `file.file.read()` on uploads — read in chunks with a hard size limit, and stream downloads via `StreamingResponse` with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment` for active MIME types (`text/html`, `image/svg+xml`, JS/XML).
   - Cache external SDK clients (e.g., `boto3` S3 clients via `@lru_cache`), never instantiate them per request.
   - Render HTML emails via the cached auto-escaping Jinja2 `Environment` in `app/email/service.py`.

---

## Adding a New Feature Checklist

1. Create `app/<feature>/` with `__init__.py`, `model.py`, `repository.py`, `service.py`, `controller.py`.
2. Include the router in `app/main.py` on `api_router`.
3. Import any new `table=True` SQLModel in **both** `app/core/db.py` and `app/alembic/env.py`.
4. Generate and review an Alembic migration:
   ```bash
   uv run alembic revision --autogenerate -m "add <feature> table"
   uv run alembic upgrade head
   ```
5. Add route and unit tests under `tests/api/routes/test_<feature>.py`.
6. If OpenAPI routes/schemas changed, regenerate the frontend client via `./scripts/generate-client.sh` from the repo root.

---

## Verification

Run inside `apps/backend-fastapi` before finishing changes:

```bash
uv run bash scripts/lint.sh   # mypy app + ty check app + ruff check + ruff format --check
uv run pytest                 # full backend test suite
```
