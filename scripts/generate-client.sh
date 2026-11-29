#! /usr/bin/env bash

set -e
set -x

cd apps/backend
FASTAPI_ENV=development uv run python -c "import app.main; import json; print(json.dumps(app.main.app.openapi()))" > ../../openapi.json
cd ../..
mv openapi.json apps/frontend/
bun run --filter frontend generate-client
bun run lint
