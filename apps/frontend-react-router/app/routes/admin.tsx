import { isRouteErrorResponse, Outlet, useFetcher } from 'react-router'
import { ErrorStatusPage, getErrorStatus } from '~/components/error-status-page'
import { Config } from '~/features/admin'
import { AdminLayout } from '~/features/admin/components/admin-layout'
import { userContext } from '~/features/users/contexts'
import { requireAdmin } from '~/features/users/middlewares'
import type { Route } from './+types/admin'

// Any authenticated user can access /admin; superuser-only routes enforce requireSuperuser
export const middleware: Route.MiddlewareFunction[] = [requireAdmin]

export async function loader({ context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  return {
    user: authSession.user,
  }
}

export default function Layout({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData
  const logoutFetcher = useFetcher()

  const handleSignOut = () => {
    logoutFetcher.submit({}, { method: 'post', action: '/logout' })
  }

  return (
    <AdminLayout
      user={{
        email: user?.email ?? '',
        id: user?.id ?? '',
        name: user?.full_name || user?.email || '',
        payload: user,
        roles: user?.is_superuser ? ['superuser'] : ['user'],
      }}
      config={Config}
      onSignOut={handleSignOut}
    >
      <Outlet />
    </AdminLayout>
  )
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error)) {
    const status = getErrorStatus(error.status)
    if (status) return <ErrorStatusPage status={status} />
  }

  const technicalDetails =
    import.meta.env.DEV && error instanceof Error ? error.stack || error.message : undefined

  return <ErrorStatusPage status={500} technicalDetails={technicalDetails} />
}
