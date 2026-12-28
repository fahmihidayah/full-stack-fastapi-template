#! /usr/bin/env bash

set -e
set -x

cd apps/backend-fastapi
FASTAPI_ENV=development uv run python -c "import app.main; import json; print(json.dumps(app.main.app.openapi()))" > ../../openapi.json
cd ../..
cp openapi.json apps/frontend-tanstack/openapi.json
cp openapi.json apps/frontend-sveltekit/openapi.json
mv openapi.json apps/frontend-react-router/openapi.json
bun run --filter frontend-tanstack generate-client
bun run --filter frontend-sveltekit generate-client
bun run --filter frontend-react-router generate-client
bun run lint
