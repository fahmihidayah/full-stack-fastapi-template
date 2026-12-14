# syntax=docker/dockerfile:1

# Build from the monorepo root:
#   docker build -f apps/frontend-react-router/Dockerfile .

# ============================================
# Stage 1: Base
# ============================================
FROM oven/bun:1.4-alpine AS base

WORKDIR /app

# ============================================
# Stage 2: Dependencies (dev + prod for build)
# ============================================
FROM base AS deps

COPY package.json bun.lock /app/
COPY apps/frontend-react-router/package.json /app/apps/frontend-react-router/

WORKDIR /app/apps/frontend-react-router
RUN bun install --filter=frontend-react-router

# ============================================
# Stage 3: Build
# ============================================
FROM deps AS build

# Non-sensitive build-time placeholder; real API_URL is injected at runtime.
ENV API_URL=http://localhost:8000

COPY apps/frontend-react-router /app/apps/frontend-react-router

WORKDIR /app/apps/frontend-react-router
RUN bun run build

# ============================================
# Stage 4: Production Runner
# ============================================
FROM oven/bun:1.4-alpine AS runner

WORKDIR /app

ARG PORT=3002
ARG API_URL=http://backend:8000

ENV NODE_ENV=production \
    PORT=${PORT} \
    API_URL=${API_URL}

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 reactrouter && \
    mkdir -p /app/apps/frontend-react-router && \
    chown -R reactrouter:nodejs /app

USER reactrouter

COPY --chown=reactrouter:nodejs package.json bun.lock /app/
COPY --chown=reactrouter:nodejs apps/frontend-react-router/package.json /app/apps/frontend-react-router/

WORKDIR /app/apps/frontend-react-router
RUN BUN_INSTALL_CACHE_DIR=/tmp/bun-cache bun install --filter=frontend-react-router --omit=dev --omit=peer && \
    rm -rf /tmp/bun-cache && \
    find /app/node_modules -type f \( -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name '*.map' \) -delete

COPY --chown=reactrouter:nodejs --from=build /app/apps/frontend-react-router/build ./build

EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD bun -e "const p = process.env.PORT || 3002; fetch('http://localhost:' + p + '/api/health').then(r => process.exit(r.status === 200 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["bun", "run", "start"]
