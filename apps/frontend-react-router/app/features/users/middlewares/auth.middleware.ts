import { redirect } from 'react-router'
import { UsersService } from '~/client'
import { userContext } from '~/features/users/contexts/user-context'
import {
  clearAuthCookie,
  getAuthToken,
  getServerApiClient,
} from '~/lib/api-client.server'
import type { Arguments } from '~/lib/types'
import type { AppUser } from '../types'

export type AuthSession = {
  user: AppUser
  token: string
}

/**
 * Resolve the current authenticated user from FastAPI using the access_token cookie.
 * Returns { session, invalidToken } so callers know whether an expired/invalid cookie should be cleared.
 */
export async function resolveSession(
  request: Request,
): Promise<{ session: AuthSession | null; hadInvalidToken: boolean }> {
  const token = await getAuthToken(request)
  if (!token) {
    return { session: null, hadInvalidToken: false }
  }

  try {
    const client = await getServerApiClient(request, { authenticated: true, token })
    const response = await UsersService.readUserMe({ client })
    return {
      session: {
        user: response.data,
        token,
      },
      hadInvalidToken: false,
    }
  } catch {
    return { session: null, hadInvalidToken: true }
  }
}

export async function getSession(request: Request): Promise<AuthSession | null> {
  const { session } = await resolveSession(request)
  return session
}

/**
 * Authentication middleware.
 * Adds authenticated user to context; redirects to /login (clearing expired cookie if needed) if unauthenticated.
 */
export async function requireAuth(args: Arguments) {
  const { session, hadInvalidToken } = await resolveSession(args.request)

  if (!session) {
    if (hadInvalidToken) {
      throw redirect('/login', {
        headers: {
          'Set-Cookie': await clearAuthCookie(),
        },
      })
    }
    throw redirect('/login')
  }

  args.context.set(userContext, { user: session.user })
}

/**
 * Optional authentication middleware.
 * Populates userContext when a valid session exists without redirecting.
 */
export async function withAuth(args: Arguments) {
  const session = await getSession(args.request)
  if (session) {
    args.context.set(userContext, { user: session.user })
  }
}

export async function isAuthenticated(args: Arguments): Promise<boolean> {
  const session = await getSession(args.request)
  return session !== null
}
