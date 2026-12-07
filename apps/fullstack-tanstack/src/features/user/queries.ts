import { queryOptions } from "@tanstack/react-query"
import { getCurrentUserFn } from "@/features/user/server/auth.functions"
import { getUsersFn } from "@/features/user/server/users.functions"
import type { UserPublic } from "@/features/user/types"

export const currentUserQueryOptions = queryOptions<UserPublic | null, Error>({
  queryKey: ["currentUser"],
  queryFn: () => getCurrentUserFn(),
  staleTime: 1000 * 60,
})

export const usersQueryOptions = (params?: { skip?: number; limit?: number }) =>
  queryOptions({
    queryKey: ["users"],
    queryFn: () =>
      getUsersFn({
        data: {
          skip: params?.skip ?? 0,
          limit: params?.limit ?? 100,
        },
      }),
  })
