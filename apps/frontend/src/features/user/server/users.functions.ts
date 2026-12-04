import { createServerFn } from "@tanstack/react-start"
import { UsersService } from "@/client"
import {
  createUserInputSchema,
  deleteUserInputSchema,
  readUsersInputSchema,
  updatePasswordMeInputSchema,
  updateUserInputSchema,
  updateUserMeInputSchema,
} from "@/features/user/schemas"
import {
  clearAuthTokenCookie,
  getServerApiClient,
  withApiErrorHandling,
} from "@/server/api-client"

export const getUsersFn = createServerFn({ method: "GET" })
  .validator(readUsersInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.readUsers({
        client,
        query: {
          skip: data?.skip ?? 0,
          limit: data?.limit ?? 100,
        },
      })
      return response.data
    })
  })

export const createUserFn = createServerFn({ method: "POST" })
  .validator(createUserInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.createUser({
        client,
        body: data,
      })
      return response.data
    })
  })

export const updateUserFn = createServerFn({ method: "POST" })
  .validator(updateUserInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.updateUser({
        client,
        path: { user_id: data.user_id },
        body: data.body,
      })
      return response.data
    })
  })

export const deleteUserFn = createServerFn({ method: "POST" })
  .validator(deleteUserInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.deleteUser({
        client,
        path: { user_id: data.user_id },
      })
      return response.data
    })
  })

export const updateUserMeFn = createServerFn({ method: "POST" })
  .validator(updateUserMeInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.updateUserMe({
        client,
        body: data,
      })
      return response.data
    })
  })

export const updatePasswordMeFn = createServerFn({ method: "POST" })
  .validator(updatePasswordMeInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.updatePasswordMe({
        client,
        body: data,
      })
      return response.data
    })
  })

export const deleteUserMeFn = createServerFn({ method: "POST" }).handler(
  async () => {
    return withApiErrorHandling(async () => {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.deleteUserMe({ client })
      clearAuthTokenCookie()
      return response.data
    })
  },
)
