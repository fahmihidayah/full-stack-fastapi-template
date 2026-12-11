# Full Stack FastAPI Template

[![Test Docker Compose](../../actions/workflows/test-docker-compose.yml/badge.svg)](../../actions/workflows/test-docker-compose.yml)
[![Test Backend](../../actions/workflows/test-backend.yml/badge.svg)](../../actions/workflows/test-backend.yml)

## Technology Stack and Features

- ⚡ [**FastAPI**](https://fastapi.tiangolo.com) for the Python backend API.
  - 🧰 [SQLModel](https://sqlmodel.tiangolo.com) for the Python SQL database interactions (ORM).
  - 🔍 [Pydantic](https://docs.pydantic.dev), used by FastAPI, for the data validation and settings management.
  - 💾 [PostgreSQL](https://www.postgresql.org) as the SQL database.
- 🚀 [React](https://react.dev) for the frontend.
  - 🧩 Built into the backend application and served by FastAPI on the same domain as the API.
  - 💃 Using TypeScript, hooks, [Vite](https://vitejs.dev), and other parts of a modern frontend stack.
  - 🎨 [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com) for the frontend components.
  - 🤖 An automatically generated frontend client.
  - 🧪 [Playwright](https://playwright.dev) for end-to-end testing.
  - 🦇 Dark mode support.
- ☁️ [FastAPI Cloud](https://fastapicloud.com) for deployment.
- 🐋 [Docker Compose](https://www.docker.com) for local services and self-hosted deployment.
  - 📞 [Traefik](https://traefik.io) as a reverse proxy with automatic HTTPS.
- 🔒 Secure password hashing by default.
- 🔑 JWT (JSON Web Token) authentication.
- 📫 Email-based password recovery.
- ✉️ [React Email](https://react.email) for email templates.
- 📬 [Mailpit](https://mailpit.axllent.org) for local email testing during development.
- ✅ Tests with [Pytest](https://pytest.org).
- 🏭 CI (continuous integration) and CD (continuous deployment) based on GitHub Actions.

### Dashboard Login

![Dashboard login screenshot](img/login.png)

### Dashboard - Admin

![Admin dashboard screenshot](img/dashboard.png)

### Dashboard - Items

![Items dashboard screenshot](img/dashboard-items.png)

### Dashboard - Dark Mode

![Dark mode dashboard screenshot](img/dashboard-dark.png)

### React Email Templates

![Email templates screenshot](img/react-email.png)

### Mailpit - Local Email Testing

![Mailpit screenshot](img/mailpit.png)

### Interactive API Documentation

![API docs](img/docs.png)

## Directory Structure

This project is organized as a **Turborepo** monorepo:

```text
.
├── apps/
│   ├── backend-fastapi/  # FastAPI backend, SQLModel models, Alembic migrations, pytest suite
│   └── frontend-tanstack/# React + TypeScript + Vite frontend, Playwright E2E tests
├── packages/
│   └── react-email/      # React Email templates (workspace package: "emails")
├── scripts/              # Shared helper scripts (OpenAPI client generation, local test runners)
├── package.json          # Root Bun workspaces & Turborepo scripts
├── turbo.json            # Turborepo task pipeline configuration
├── pyproject.toml        # Root uv workspace configuration
└── compose.yml           # Docker Compose services (PostgreSQL, Mailpit, backend, etc.)
```

## Requirements & Tool Installation

- [**uv**](https://docs.astral.sh/uv/getting-started/installation/) (Python package & workspace manager; automatically manages Python `>=3.14`):
  ```bash
  curl -LsSf https://astral.sh/uv/install.sh | sh
  ```
- [**Bun**](https://bun.sh/docs/installation) (JavaScript runtime, package manager, and workspace runner; `turbo` is installed as a dev dependency):
  ```bash
  curl -fsSL https://bun.sh/install | bash
  ```
- [**Docker**](https://docs.docker.com/get-docker/) (for running PostgreSQL and Mailpit locally via Docker Compose, or use a local PostgreSQL instance matching `.env`).

## Getting Started & Running Commands

1. **Install dependencies** (from the repository root):
   ```bash
   uv sync
   bun install
   ```

2. **Start database & local services** (e.g. PostgreSQL via Docker Compose):
   ```bash
   docker compose up -d db mailpit
   ```

3. **Run database migrations & seed initial data**:
   ```bash
   bun run prestart
   # or directly with uv:
   uv run bash apps/backend-fastapi/scripts/prestart.sh
   ```

4. **Start development servers** (runs both FastAPI on `http://127.0.0.1:8000` and Vite on `http://localhost:5173`):
   ```bash
   bun run dev
   ```

### Common Root Commands

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start backend (`:8000`) and frontend (`:5173`) dev servers via Turborepo |
| `bun run build` | Build frontend, email templates, and compile-check backend |
| `bun run prestart` | Run Alembic migrations and `app.initial_data` seed script |
| `bun run lint` | Run `mypy`, `ty`, `ruff` (backend) and `biome` (frontend & emails) |
| `bun run test` | Run all tests (backend pytest + frontend Playwright E2E) |
| `bun run test:backend` | Run backend pytest suite with coverage |
| `bun run test:frontend` | Run frontend Playwright E2E tests |
| `bun run sync` | Alias for `uv sync` |
| `bun run email:dev` | Start React Email preview server (`:3333`) |
| `bun run email:export` | Export React Email templates to `apps/backend-fastapi/app/email-templates` |
| `bun run generate-client` | Regenerate the frontend TypeScript API client from OpenAPI |

## Backend Development

Backend docs: [apps/backend-fastapi/README.md](./apps/backend-fastapi/README.md).

## Frontend Development

Frontend docs: [apps/frontend-tanstack/README.md](./apps/frontend-tanstack/README.md).

## Deployment

FastAPI Cloud deployment: [deployment.md](./deployment.md).

Self-hosted deployment with Docker Compose: [deployment-docker-compose.md](./deployment-docker-compose.md).

## Development

General development docs: [development.md](./development.md).

This includes the local FastAPI and Vite workflow, Docker Compose services, `.env` configuration, and more.

## Release Notes

Check the file [release-notes.md](./release-notes.md).

## License

The Full Stack FastAPI Template is licensed under the terms of the MIT license.
