import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { UsersService } from "@/client"
import {
  clearAuthTokenCookie,
  getServerApiClient,
  withApiErrorHandling,
} from "@/server/api-client"

const readUsersInputSchema = z
  .object({
    skip: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(500).default(100),
  })
  .optional()

const createUserInputSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  full_name: z.string().nullable().optional(),
  is_superuser: z.boolean().optional(),
  is_active: z.boolean().optional(),
})

const updateUserInputSchema = z.object({
  user_id: z.string().min(1),
  body: z.object({
    email: z.email().nullable().optional(),
    password: z.string().min(8).nullable().optional(),
    full_name: z.string().nullable().optional(),
    is_superuser: z.boolean().optional(),
    is_active: z.boolean().optional(),
  }),
})

const deleteUserInputSchema = z.object({
  user_id: z.string().min(1),
})

const updateUserMeInputSchema = z.object({
  full_name: z.string().nullable().optional(),
  email: z.email().nullable().optional(),
})

const updatePasswordMeInputSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8),
})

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
