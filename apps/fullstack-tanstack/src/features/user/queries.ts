import { queryOptions } from "@tanstack/react-query"
import { getCurrentUserFn } from "@/features/user/server/auth.functions"
import { getUsersFn } from "@/features/user/server/users.functions"
import type { UserPublic } from "@/features/user/types"

export const currentUserQueryOptions = queryOptions<UserPublic | null, Error>({
  queryKey: ["currentUser"],
  queryFn: () => getCurrentUserFn(),
  staleTime: 1000 * 60,
})

export const usersQueryOptions = (params?: {
  skip?: number
  limit?: number
}) => {
  const skip = params?.skip ?? 0
  const limit = params?.limit ?? 100
  return queryOptions({
    queryKey: ["users", { skip, limit }],
    queryFn: () =>
      getUsersFn({
        data: { skip, limit },
      }),
  })
}
