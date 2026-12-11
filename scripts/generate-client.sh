#! /usr/bin/env bash

set -e
set -x

cd apps/backend-fastapi
FASTAPI_ENV=development uv run python -c "import app.main; import json; print(json.dumps(app.main.app.openapi()))" > ../../openapi.json
cd ../..
mv openapi.json apps/frontend-tanstack/
bun run --filter frontend-tanstack generate-client
bun run lint
