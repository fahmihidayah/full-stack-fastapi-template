# syntax=docker/dockerfile:1

# ============================================
# Stage 1: Base
# ============================================
FROM oven/bun:1.4-alpine AS base

WORKDIR /app

# ============================================
# Stage 2: Dependencies (dev + prod for build)
# ============================================
FROM base AS deps

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# ============================================
# Stage 3: Build
# ============================================
FROM deps AS build

# Server modules validate env at build time; use non-sensitive placeholders here.
# Production values are injected at runtime.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    BETTER_AUTH_SECRET=build-only-secret-not-valid-at-runtime \
    BETTER_AUTH_URL=http://localhost:3000

COPY . .
RUN bun run build

# ============================================
# Stage 4: Production Runner
# ============================================
FROM oven/bun:1.4-alpine AS runner

WORKDIR /app

ARG PORT=3000

ENV NODE_ENV=production \
    PORT=${PORT}

# Create non-root user and writable directories before installing/copying files
# so we avoid a recursive chown layer that duplicates node_modules on OverlayFS.
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 reactrouter && \
    mkdir -p /app/uploads/media && \
    chown -R reactrouter:nodejs /app

USER reactrouter

COPY --chown=reactrouter:nodejs package.json bun.lock ./
RUN BUN_INSTALL_CACHE_DIR=/tmp/bun-cache bun install --frozen-lockfile --omit=dev --omit=peer && \
    rm -rf /tmp/bun-cache && \
    find /app/node_modules -type f \( -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name '*.map' \) -delete

COPY --chown=reactrouter:nodejs --from=build /app/build ./build

EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD bun -e "const p = process.env.PORT || 3000; fetch('http://localhost:' + p + '/api/health').then(r => process.exit(r.status === 200 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["bun", "run", "start"]
