#!/usr/bin/env bash
set -euo pipefail

# Creates the dedicated local PostgreSQL databases for all database-backed apps
# if they do not already exist.
PG_ADMIN_URL="${PG_ADMIN_URL:-postgresql://root:password@localhost:5432/postgres}"
DATABASES=(
  "fast-api-db"
  "backend-go-db"
  "fullstack-tanstack-db"
  "fullstack-sveltekit-db"
  "react-router-db"
  "django-db"
)

for db in "${DATABASES[@]}"; do
  exists=$(psql "$PG_ADMIN_URL" -tAc "SELECT 1 FROM pg_database WHERE datname = '${db}'")
  if [ "$exists" = "1" ]; then
    echo "Database '${db}' already exists."
  else
    echo "Creating database '${db}'..."
    psql "$PG_ADMIN_URL" -c "CREATE DATABASE \"${db}\";"
  fi
done
