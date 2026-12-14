import { redirect } from 'react-router'
import { userContext } from '~/features/users/contexts/user-context'
import type { Arguments } from '~/lib/types'
import { requireAuth } from './auth.middleware'

/**
 * Admin area middleware.
 * Any authenticated user can enter /admin (matching backend-fastapi & frontend-tanstack).
 * Superuser-only sections (/admin/users, /admin/categories) use requireSuperuser.
 */
export async function requireAdmin(args: Arguments) {
  await requireAuth(args)
}

/**
 * Superuser authorization middleware for /admin/users and /admin/categories.
 */
export async function requireSuperuser(args: Arguments) {
  await requireAuth(args)
  const authSession = args.context.get(userContext)

  if (!authSession?.user) {
    throw redirect('/login')
  }

  if (!authSession.user.is_superuser) {
    throw new Response('Forbidden - Superuser access required', { status: 403 })
  }
}

/**
 * Standard authenticated user middleware for /account.
 */
export async function requireUser(args: Arguments) {
  await requireAuth(args)
}
