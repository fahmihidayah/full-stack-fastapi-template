import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { LoginService, type UserPublic, UsersService } from "@/client"
import {
  clearAuthTokenCookie,
  getAuthToken,
  getServerApiClient,
  setAuthTokenCookie,
  withApiErrorHandling,
} from "@/server/api-client"

const loginInputSchema = z.object({
  username: z.email(),
  password: z.string().min(1),
})

const registerInputSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  full_name: z.string().nullable().optional(),
})

const recoverPasswordInputSchema = z.object({
  email: z.email(),
})

const resetPasswordInputSchema = z.object({
  token: z.string().min(1),
  new_password: z.string().min(8),
})

export const getCurrentUserFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserPublic | null> => {
    const token = getAuthToken()
    if (!token) {
      return null
    }

    try {
      const client = getServerApiClient({ authenticated: true })
      const response = await UsersService.readUserMe({ client })
      return response.data
    } catch {
      clearAuthTokenCookie()
      return null
    }
  },
)

export const loginFn = createServerFn({ method: "POST" })
  .validator(loginInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(
      async () => {
        const client = getServerApiClient({ authenticated: false })
        const response = await LoginService.loginAccessToken({
          client,
          body: {
            username: data.username,
            password: data.password,
          },
        })
        setAuthTokenCookie(response.data.access_token)
        return { ok: true as const }
      },
      { clearCookieOnUnauthorized: false },
    )
  })

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
  clearAuthTokenCookie()
  return { ok: true as const }
})

export const registerUserFn = createServerFn({ method: "POST" })
  .validator(registerInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(
      async () => {
        const client = getServerApiClient({ authenticated: false })
        const response = await UsersService.registerUser({
          client,
          body: data,
        })
        return response.data
      },
      { clearCookieOnUnauthorized: false },
    )
  })

export const recoverPasswordFn = createServerFn({ method: "POST" })
  .validator(recoverPasswordInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(
      async () => {
        const client = getServerApiClient({ authenticated: false })
        const response = await LoginService.recoverPassword({
          client,
          path: { email: data.email },
        })
        return response.data
      },
      { clearCookieOnUnauthorized: false },
    )
  })

export const resetPasswordFn = createServerFn({ method: "POST" })
  .validator(resetPasswordInputSchema)
  .handler(async ({ data }) => {
    return withApiErrorHandling(
      async () => {
        const client = getServerApiClient({ authenticated: false })
        const response = await LoginService.resetPassword({
          client,
          body: data,
        })
        return response.data
      },
      { clearCookieOnUnauthorized: false },
    )
  })
