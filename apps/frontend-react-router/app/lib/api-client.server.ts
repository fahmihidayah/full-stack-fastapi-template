import { AxiosError } from 'axios'
import { createCookie, redirect } from 'react-router'
import { createClient, createConfig } from '~/client/client'
import type { ClientOptions } from '~/client/types.gen'
import { env } from '~/env'

export const AUTH_COOKIE_NAME = 'access_token'
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 8 // 8 days (matches FastAPI default)

export const authTokenCookie = createCookie(AUTH_COOKIE_NAME, {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/',
  maxAge: AUTH_COOKIE_MAX_AGE,
})

export async function getAuthToken(request: Request): Promise<string | null> {
  const cookieHeader = request.headers.get('Cookie')
  if (!cookieHeader) {
    return null
  }
  const value = await authTokenCookie.parse(cookieHeader)
  return typeof value === 'string' && value.length > 0 ? value : null
}

export async function serializeAuthCookie(token: string): Promise<string> {
  return authTokenCookie.serialize(token, {
    maxAge: AUTH_COOKIE_MAX_AGE,
  })
}

export async function clearAuthCookie(): Promise<string> {
  return authTokenCookie.serialize('', {
    maxAge: 0,
    expires: new Date(0),
  })
}

export function getApiBaseUrl(): string {
  return env.API_URL
}

export function getPublicApiBaseUrl(): string {
  return env.API_PUBLIC_URL || env.API_URL
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  const base = getPublicApiBaseUrl().replace(/\/+$/, '')
  const path = url.startsWith('/') ? url : `/${url}`
  return `${base}${path}`
}

/**
 * Creates a per-request isolated API client so concurrent SSR requests
 * never share auth headers or mutate global client state.
 */
export async function getServerApiClient(
  request?: Request,
  options?: { authenticated?: boolean; token?: string | null },
) {
  const authenticated = options?.authenticated ?? true
  let token: string | null = null

  if (authenticated) {
    token = options?.token !== undefined ? options.token : request ? await getAuthToken(request) : null
  }

  return createClient(
    createConfig<ClientOptions>({
      baseURL: getApiBaseUrl(),
      throwOnError: true,
      ...(token ? { auth: () => token } : {}),
    }),
  )
}

export function extractApiErrorDetail(err: unknown): string {
  if (err instanceof AxiosError) {
    const errDetail = (err.response?.data as { detail?: unknown } | undefined)?.detail
    if (Array.isArray(errDetail) && errDetail.length > 0) {
      const first = errDetail[0] as { msg?: string }
      if (typeof first?.msg === 'string') {
        return first.msg
      }
    }
    if (typeof errDetail === 'string') {
      return errDetail
    }
    return err.message || 'Request failed'
  }
  if (err instanceof Error) {
    return err.message
  }
  return 'Something went wrong'
}

export function getApiErrorStatus(err: unknown): number | undefined {
  if (err instanceof AxiosError) {
    return err.response?.status
  }
  return undefined
}

export function isUnauthorizedError(err: unknown): boolean {
  return getApiErrorStatus(err) === 401
}

/**
 * Runs a server-side FastAPI call and automatically clears the expired auth cookie
 * and redirects to /login on HTTP 401 responses.
 */
export async function withApiAuthHandling<T>(
  fn: () => Promise<T>,
  options?: { redirectOnUnauthorized?: boolean; loginPath?: string },
): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (isUnauthorizedError(err) && options?.redirectOnUnauthorized !== false) {
      const setCookie = await clearAuthCookie()
      throw redirect(options?.loginPath ?? '/login', {
        headers: { 'Set-Cookie': setCookie },
      })
    }
    throw err
  }
}
