import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { AxiosError } from "axios"
import { client } from "./client/client.gen"
import { routeTree } from "./routeTree.gen"

client.setConfig({
  baseURL: import.meta.env.VITE_API_URL ?? "",
  auth: () =>
    typeof window !== "undefined"
      ? localStorage.getItem("access_token") || ""
      : "",
})

const handleApiError = (error: Error) => {
  if (
    typeof window !== "undefined" &&
    error instanceof AxiosError &&
    [401, 403].includes(error.response?.status ?? 0)
  ) {
    localStorage.removeItem("access_token")
    window.location.href = "/login"
  }
}

export function getRouter() {
  const queryClient = new QueryClient({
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
  })

  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
