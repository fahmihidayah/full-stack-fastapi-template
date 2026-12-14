import type { AppUser } from '~/features/users/types'

export function getPostLoginPath(_user?: AppUser | null): string {
  return '/admin'
}
