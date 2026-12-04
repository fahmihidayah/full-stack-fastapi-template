import { createFileRoute } from "@tanstack/react-router"

import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/_layout/")({
  component: Dashboard,
  head: () => ({
    meta: [
      {
        title: m.dashboard_page_title(),
      },
    ],
  }),
})

function Dashboard() {
  const { user: currentUser } = useAuth()

  return (
    <div>
      <div>
        <h1 className="text-2xl truncate max-w-sm">
          {m.dashboard_greeting({
            name: currentUser?.full_name || currentUser?.email || "",
          })}
        </h1>
        <p className="text-muted-foreground">{m.dashboard_welcome()}</p>
      </div>
    </div>
  )
}
