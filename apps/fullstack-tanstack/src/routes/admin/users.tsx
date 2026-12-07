import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, redirect } from "@tanstack/react-router"
import { Suspense } from "react"
import { DataTable } from "@/components/Common/DataTable"
import AddUser from "@/features/user/components/admin/AddUser"
import {
  columns,
  type UserTableData,
} from "@/features/user/components/admin/columns"
import PendingUsers from "@/features/user/components/admin/PendingUsers"
import useAuth from "@/features/user/hooks/useAuth"
import { usersQueryOptions } from "@/features/user/queries"
import type { UserPublic } from "@/features/user/types"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/admin/users")({
  component: AdminUsers,
  beforeLoad: async ({ context }) => {
    if (!context.user.is_superuser) {
      throw redirect({
        to: "/admin",
      })
    }
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(usersQueryOptions()),
  head: () => ({
    meta: [
      {
        title: m.admin_page_title(),
      },
    ],
  }),
})

function UsersTableContent() {
  const { user: currentUser } = useAuth()
  const { data: users } = useSuspenseQuery(usersQueryOptions())

  const tableData: UserTableData[] = users.data.map((user: UserPublic) => ({
    ...user,
    isCurrentUser: currentUser?.id === user.id,
  }))

  return <DataTable columns={columns} data={tableData} />
}

function UsersTable() {
  return (
    <Suspense fallback={<PendingUsers />}>
      <UsersTableContent />
    </Suspense>
  )
}

function AdminUsers() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {m.admin_heading()}
          </h1>
          <p className="text-muted-foreground">{m.admin_subheading()}</p>
        </div>
        <AddUser />
      </div>
      <UsersTable />
    </div>
  )
}
