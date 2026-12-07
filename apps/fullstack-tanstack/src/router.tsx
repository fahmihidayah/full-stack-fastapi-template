import {
  dehydrate,
  hydrate,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen"
import { UNAUTHORIZED_ERROR_PREFIX } from "./utils"

const handleApiError = (error: Error) => {
  if (
    typeof window !== "undefined" &&
    error.message.startsWith(UNAUTHORIZED_ERROR_PREFIX)
  ) {
    window.location.href = "/login"
  }
}

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 30,
      },
    },
    queryCache: new QueryCache({
      onError: handleApiError,
    }),
    mutationCache: new MutationCache({
      onError: handleApiError,
    }),
  })

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    dehydrate: () => ({
      queryClientState: JSON.stringify(
        dehydrate(queryClient, {
          shouldDehydrateMutation: () => false,
        }),
      ),
    }),
    hydrate: (dehydrated) => {
      hydrate(queryClient, JSON.parse(dehydrated.queryClientState))
    },
  })

  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
