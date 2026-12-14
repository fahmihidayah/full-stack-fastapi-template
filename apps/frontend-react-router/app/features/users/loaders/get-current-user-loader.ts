import type { LoaderFunctionArgs } from 'react-router'
import { getSession } from '~/features/users/middlewares'

export async function getCurrentUserLoader({ request }: LoaderFunctionArgs) {
  const session = await getSession(request)
  return session?.user ?? null
}
