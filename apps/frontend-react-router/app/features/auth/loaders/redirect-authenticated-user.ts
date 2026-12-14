import { redirect } from 'react-router'
import { getSession } from '~/features/users/middlewares'

export async function redirectAuthenticatedUser(request: Request) {
  const session = await getSession(request)
  if (session) {
    throw redirect('/admin')
  }
}
