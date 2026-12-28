import { type Cookies, redirect } from "@sveltejs/kit"
import { AxiosError } from "axios"
import type { ClientOptions, UserPublic } from "#lib/client"
import { createClient, createConfig } from "#lib/client/client"
import { env } from "./env"

export const AUTH_COOKIE_NAME = "access_token"
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 8 // 8 days (matches backend default)

export function getApiBaseUrl(): string {
  return env.API_URL
}

export function getPublicApiBaseUrl(): string {
  return env.VITE_API_URL || env.API_URL
}

export function resolveServerMediaUrl(url: string | null | undefined): string {
  if (!url) return ""
  if (/^https?:\/\//i.test(url)) return url
  const base = getPublicApiBaseUrl().replace(/\/+$/, "")
  const path = url.startsWith("/") ? url : `/${url}`
  return `${base}${path}`
}

export function getAuthToken(cookies: Cookies): string | undefined {
  const token = cookies.get(AUTH_COOKIE_NAME)
  return token && token.length > 0 ? token : undefined
}

export function setAuthTokenCookie(cookies: Cookies, token: string): void {
  cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: AUTH_COOKIE_MAX_AGE,
  })
}

export function clearAuthTokenCookie(cookies: Cookies): void {
  cookies.delete(AUTH_COOKIE_NAME, {
    path: "/",
  })
}

/**
 * Creates a per-request isolated API client so concurrent SSR requests
 * never share auth headers or mutate global client state.
 */
export function getServerApiClient(
  cookies?: Cookies,
  options?: { authenticated?: boolean },
) {
  const authenticated = options?.authenticated ?? true
  const token = authenticated && cookies ? getAuthToken(cookies) : undefined

  return createClient(
    createConfig<ClientOptions>({
      baseURL: getApiBaseUrl(),
      throwOnError: true,
      ...(token ? { auth: () => token } : {}),
    }),
  )
}

export function getApiErrorStatus(err: unknown): number | undefined {
  if (err instanceof AxiosError) {
    return err.response?.status
  }
  return undefined
}

export function extractApiErrorDetail(err: unknown): string {
  if (err instanceof AxiosError) {
    const errDetail = (err.response?.data as { detail?: unknown } | undefined)
      ?.detail

    if (Array.isArray(errDetail) && errDetail.length > 0) {
      const first = errDetail[0] as { msg?: string }
      if (typeof first?.msg === "string") {
        return first.msg
      }
    }
    if (typeof errDetail === "string") {
      return errDetail
    }
    return err.message || "Request failed"
  }

  if (err instanceof Error) {
    return err.message
  }

  return "Something went wrong"
}

/**
 * Runs a server-side backend API call and automatically clears the expired
 * auth cookie and redirects to /login on HTTP 401 responses.
 */
export async function withApiAuthHandling<T>(
  cookies: Cookies,
  fn: () => Promise<T>,
  options?: { redirectOnUnauthorized?: boolean },
): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (
      getApiErrorStatus(err) === 401 &&
      options?.redirectOnUnauthorized !== false
    ) {
      clearAuthTokenCookie(cookies)
      redirect(303, "/login")
    }
    throw err
  }
}

export function requireLocalsUser(locals: App.Locals): UserPublic {
  if (!locals.user) {
    redirect(303, "/login")
  }
  return locals.user
}

export function requireLocalsAdmin(locals: App.Locals): UserPublic {
  const user = requireLocalsUser(locals)
  if (!user.is_superuser) {
    redirect(303, "/admin")
  }
  return user
}
