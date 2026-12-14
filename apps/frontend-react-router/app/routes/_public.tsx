import { Outlet } from 'react-router'
import { LandingFooter, LandingHeader } from '~/features/page/components/landing'
import { getSession } from '~/features/users/middlewares'

export function meta() {
  return [
    { title: 'Starter' },
    { name: 'description', content: 'A production-ready starter for full-stack web applications.' },
  ]
}

export async function loader({ request }: { request: Request }) {
  const session = await getSession(request)
  return {
    user: session?.user
      ? {
          id: session.user.id,
          name: session.user.full_name || session.user.email,
          email: session.user.email,
          image: null,
        }
      : null,
  }
}

export default function Home({ loaderData }: { loaderData: Awaited<ReturnType<typeof loader>> }) {
  const data = loaderData

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <LandingHeader user={data?.user} />
      <main className="flex-1">
        <Outlet />
      </main>
      <LandingFooter />
    </div>
  )
}
