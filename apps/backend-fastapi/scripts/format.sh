#!/bin/sh -e
set -x

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

ruff check app scripts --fix
ruff format app scripts
