# @fahmihidayah/quickapp

Single-command TypeScript CLI to scaffold backend, frontend, separated (`backend/` + `frontend/`), or fullstack apps from Git starter templates.

## Quick Start

```bash
# Run without installing (after publishing to npm)
bunx @fahmihidayah/quickapp
# or
npx @fahmihidayah/quickapp

# Or install globally
bun add -g @fahmihidayah/quickapp
```

## Usage

### Interactive mode
```bash
quickapp
# or pass the project name up front
quickapp my-app
```

### Single-command flags
```bash
# Fullstack app
quickapp my-app --fullstack tanstack

# Separated backend + frontend (creates my-app/backend and my-app/frontend)
quickapp my-app --backend fastapi --frontend tanstack

# Backend only or Frontend only
quickapp my-api --backend go
quickapp my-web --frontend sveltekit

# List available templates
quickapp list
```

### Useful options
- `-r, --registry <path-or-url>` — Use a custom `templates.json` from a local file or remote URL.
- `--from-local <dir>` — Copy monorepo templates from a local checkout instead of cloning over Git.
- `--no-git` — Skip `git init` after scaffolding.
- `--force` — Overwrite the target directory if it already exists and is non-empty.

## Customizing Templates (`templates.json`)

Each entry supports either a **monorepo subfolder** (via `subpath`, fetched with shallow `git sparse-checkout`) or a **standalone Git repo** (omit `subpath`):

```json
{
  "backend": [
    {
      "id": "fastapi",
      "name": "FastAPI (Python)",
      "description": "FastAPI + SQLModel + PostgreSQL",
      "repo": "fahmihidayah/full-stack-fastapi-template",
      "ref": "main",
      "subpath": "apps/backend-fastapi",
      "nextSteps": ["uv sync", "uv run fastapi dev app/main.py"]
    },
    {
      "id": "custom-api",
      "name": "My External API",
      "description": "Standalone Git repository",
      "repo": "my-org/my-api-starter",
      "ref": "main"
    }
  ],
  "frontend": [],
  "fullstack": []
}
```

## Development

```bash
# Run directly with Bun
bun run dev -- list
bun run dev -- my-app --backend fastapi --frontend tanstack --from-local ../..

# Build standalone Node/Bun CLI bundle
bun run build

# Typecheck & test
bun run typecheck
bun test
```
