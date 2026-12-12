#!/usr/bin/env bash
set -euo pipefail

# Run unit tests with race detection and generate coverage profile + HTML report
# (mirrors apps/backend-fastapi/scripts/test.sh).

go test -buildvcs=false -short -race -covermode=atomic -coverprofile=coverage.out \
  ./internal/utility/security \
  ./internal/middleware \
  ./internal/domain/email \
  ./internal/domain/user \
  ./internal/domain/media \
  ./internal/domain/category \
  ./internal/domain/post \
  ./internal/domain/author/handler \
  ./internal/domain/author/usecase \
  ./internal/domain/book/handler \
  ./internal/domain/book/usecase

go tool cover -func=coverage.out
go tool cover -html=coverage.out -o coverage.html
echo "HTML coverage report written to coverage.html"
