# Frontend Agent Guide (`apps/frontend-tanstack`)

Full-stack SSR app built with **TanStack Start v1.170 (Vite 8)**, React 19, TanStack Router, TanStack Query, Zod v4, Tailwind CSS v4, Shadcn/Radix UI, Paraglide i18n, and Biome.

> **Important:** This app uses Vite-native `@tanstack/react-start` (`vite.config.ts`) — do **not** use legacy Vinxi (`@tanstack/start`, `app.config.ts`).

---

## Directory Structure & Import Rules

```text
src/
├── routes/                  # Thin file-based routes (beforeLoad, loader, head, page shell)
├── features/<name>/         # Domain modules (e.g. user/, items/)
│   ├── components/          # Feature-specific UI components
│   ├── server/              # *.functions.ts (createServerFn RPC endpoints)
│   ├── queries.ts           # TanStack Query queryOptions() wrapping GET server functions
│   ├── schemas.ts           # Zod validation schemas shared by server functions
│   └── hooks/               # Feature-specific hooks (create only when needed)
├── server/
│   └── api-client.ts        # Shared server-only API client, cookie & error helpers
├── client/                  # Auto-generated OpenAPI SDK (@hey-api/openapi-ts) — do not edit
├── components/              # Truly shared UI only (ui/, Common/, Sidebar/, providers)
└── hooks/                   # Truly global hooks (useMobile, useCustomToast, useCopyToClipboard)
```

- **Import direction:** `routes/` → `features/*` → shared (`components/`, `hooks/`, `lib/`, `server/api-client.ts`).
- Do **not** create empty placeholder folders (`hooks/`, `utils/`, `types/`) inside features; add them only when needed.
- Reuse generated DTO types from `@/client` (`import type { ... } from "@/client"`). Use `schemas.ts` for Zod validation schemas.

---

## Hard Rules (SSR & Security)

1. **All backend API calls go through `createServerFn`:**
   - Never call `@/client` services (`ItemsService`, `UsersService`, `LoginService`, etc.) directly from components, hooks, or route `beforeLoad`/`loader`.
   - Wrap every backend call in `createServerFn({ method: "GET" | "POST" })` inside `src/features/<feature>/server/*.functions.ts`.
   - Validate inputs with `.validator(zodSchema)` (TanStack Start v1.170 uses `.validator`, **not** `.inputValidator`).
2. **Per-request API client isolation:**
   - Always create a fresh client inside each handler via `getServerApiClient({ authenticated: true | false })` and wrap calls in `withApiErrorHandling(...)` from `@/server/api-client`.
   - Never mutate the global `client` singleton in `@/client/client.gen`.
3. **Strict client/server boundary:**
   - Never import `@/server/api-client` or `@tanstack/react-start/server` outside `src/server/` or `*.functions.ts`.
   - Backend base URL is server-only (`process.env.API_URL`), never exposed in client-only code.
4. **Authentication is HTTP-only cookie-based:**
   - Never read or write `access_token` in `localStorage`.
   - Use `currentUserQueryOptions` (`@/features/user/queries`) in route `beforeLoad` guards and `useAuth()` (`@/features/user/hooks/useAuth`) in components.
5. **SSR data prefetching:**
   - Prefetch `GET` queries in route `loader` via `context.queryClient.ensureQueryData(someQueryOptions())` so `QueryClient` dehydrates/hydrates automatically via `src/router.tsx`.

---

## Minimal Pattern

```ts
// src/features/<feature>/server/<feature>.functions.ts
import { createServerFn } from "@tanstack/react-start"
import { SomeService } from "@/client"
import { myInputSchema } from "@/features/<feature>/schemas"
import { getServerApiClient, withApiErrorHandling } from "@/server/api-client"

export const getSomethingFn = createServerFn({ method: "GET" })
  .validator(myInputSchema)
  .handler(async ({ data }) =>
    withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      return (await SomeService.read({ client, query: data })).data
    }),
  )
```

```ts
// src/features/<feature>/queries.ts
import { queryOptions } from "@tanstack/react-query"
import { getSomethingFn } from "@/features/<feature>/server/<feature>.functions"

export const somethingQueryOptions = () =>
  queryOptions({
    queryKey: ["something"],
    queryFn: () => getSomethingFn({ data: { skip: 0, limit: 100 } }),
  })
```

---

## Verification

Run inside `apps/frontend-tanstack` before finishing changes:

```bash
bun run lint   # Biome check & format
bun run build  # Paraglide compile + tsc -p tsconfig.build.json + Vite client & SSR server build
```
