import {
  deleteCookie,
  getCookie,
  setCookie,
} from "@tanstack/react-start/server"
import { AxiosError } from "axios"
import { createClient, createConfig } from "@/client/client"
import type { ClientOptions } from "@/client/types.gen"
import { UNAUTHORIZED_ERROR_PREFIX } from "@/utils"

export const AUTH_COOKIE_NAME = "access_token"

function getApiBaseUrl(): string {
  return (
    process.env.API_URL || process.env.VITE_API_URL || "http://localhost:8000"
  )
}

export function getAuthToken(): string | undefined {
  return getCookie(AUTH_COOKIE_NAME)
}

export function setAuthTokenCookie(token: string): void {
  setCookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 8, // 8 days (matches FastAPI default)
  })
}

export function clearAuthTokenCookie(): void {
  deleteCookie(AUTH_COOKIE_NAME, {
    path: "/",
  })
}

/**
 * Creates a per-request isolated API client so concurrent SSR requests
 * never share auth headers or mutate global client state.
 */
export function getServerApiClient(options?: { authenticated?: boolean }) {
  const authenticated = options?.authenticated ?? true
  const token = authenticated ? getAuthToken() : undefined

  return createClient(
    createConfig<ClientOptions>({
      baseURL: getApiBaseUrl(),
      throwOnError: true,
      ...(token ? { auth: () => token } : {}),
    }),
  )
}

function extractAxiosErrorDetail(err: AxiosError): string {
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

/**
 * Wraps server-side API calls to normalize FastAPI/Axios errors across
 * the TanStack Start RPC boundary and clear expired auth cookies on 401.
 */
export async function withApiErrorHandling<T>(
  fn: () => Promise<T>,
  options?: { clearCookieOnUnauthorized?: boolean },
): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof AxiosError) {
      const status = err.response?.status
      const message = extractAxiosErrorDetail(err)

      if (
        (status === 401 || status === 403) &&
        options?.clearCookieOnUnauthorized !== false
      ) {
        if (status === 401) {
          clearAuthTokenCookie()
        }
        throw new Error(`${UNAUTHORIZED_ERROR_PREFIX}${message}`)
      }

      throw new Error(message)
    }

    if (err instanceof Error) {
      throw err
    }

    throw new Error("Something went wrong")
  }
}
