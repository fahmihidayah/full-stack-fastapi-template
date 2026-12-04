import { queryOptions } from "@tanstack/react-query"
import { getItemsFn } from "@/features/items/server/items.functions"

export const itemsQueryOptions = (params?: { skip?: number; limit?: number }) =>
  queryOptions({
    queryKey: ["items"],
    queryFn: () =>
      getItemsFn({
        data: {
          skip: params?.skip ?? 0,
          limit: params?.limit ?? 100,
        },
      }),
  })
