#! /usr/bin/env bash

set -e
set -x

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

# Run migrations
alembic upgrade head

# Create initial data in DB
python -m app.initial_data
