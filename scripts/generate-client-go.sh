#! /usr/bin/env bash

set -e
set -x

cd apps/backend-go
API_ENV=development go run ./cmd/openapi/main.go > ../../openapi.json
cd ../..
mv openapi.json apps/frontend-tanstack/
bun run --filter frontend-tanstack generate-client
bun run lint
