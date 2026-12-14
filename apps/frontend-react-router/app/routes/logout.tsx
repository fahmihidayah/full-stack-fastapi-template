import { redirect } from 'react-router'
import { clearAuthCookie } from '~/lib/api-client.server'

export async function action() {
  return redirect('/login', {
    headers: {
      'Set-Cookie': await clearAuthCookie(),
    },
  })
}

export async function loader() {
  return redirect('/login')
}
