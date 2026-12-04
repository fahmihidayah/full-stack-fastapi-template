import { queryOptions, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, redirect } from "@tanstack/react-router"
import { Suspense } from "react"

import type { UserPublic } from "@/client"
import AddUser from "@/components/Admin/AddUser"
import { columns, type UserTableData } from "@/components/Admin/columns"
import { DataTable } from "@/components/Common/DataTable"
import PendingUsers from "@/components/Pending/PendingUsers"
import useAuth from "@/hooks/useAuth"
import { m } from "@/paraglide/messages"
import { getUsersFn } from "@/server/functions/users.functions"

function getUsersQueryOptions() {
  return queryOptions({
    queryFn: () => getUsersFn({ data: { skip: 0, limit: 100 } }),
    queryKey: ["users"],
  })
}

export const Route = createFileRoute("/_layout/admin")({
  component: Admin,
  beforeLoad: async ({ context }) => {
    if (!context.user.is_superuser) {
      throw redirect({
        to: "/",
      })
    }
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(getUsersQueryOptions()),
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
  const { data: users } = useSuspenseQuery(getUsersQueryOptions())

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

function Admin() {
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
