import { useEffect, useMemo, useState } from 'react'
import { useActionData, useLoaderData, useSearchParams, useSubmit } from 'react-router'
import { toast } from 'sonner'
import createColumn from '~/features/admin/components/table/column/create-column'
import {
  DataTable,
  DeleteDialog,
  PageHeader,
  TablePagination,
} from '~/features/admin/components/table/table-list'
import { deleteManyUsersAction } from '~/features/users/actions/delete-many-user-action'
import { deleteUserAction } from '~/features/users/actions/delete-user-action'
import { getUsersLoader } from '~/features/users/loaders/get-users-loader'
import { requireSuperuser } from '~/features/users/middlewares'
import type { AppUser } from '~/features/users/types'
import type { Route } from './+types/users._index'

export const middleware: Route.MiddlewareFunction[] = [requireSuperuser]

export async function loader(args: Route.LoaderArgs) {
  const users = await getUsersLoader(args)
  return { users }
}

export async function action(args: Route.ActionArgs) {
  const formData = await args.request.clone().formData()
  const intent = formData.get('intent')

  if (intent === 'delete') {
    const userId = formData.get('userId')?.toString()
    if (userId) {
      return deleteUserAction({ ...args, params: { id: userId } })
    }
  }

  if (intent === 'deleteMany') {
    const idsJson = formData.get('ids')?.toString()
    if (idsJson) {
      return deleteManyUsersAction(args)
    }
  }

  return { success: false, message: 'Invalid action' }
}

export function meta() {
  return [{ title: 'Users - Dashboard' }, { name: 'description', content: 'Manage your users' }]
}

export default function DashboardUsersPage() {
  const { users: response } = useLoaderData<typeof loader>()
  const actionData = useActionData<typeof action>()
  const loaderData = response.data
  const [searchParams, setSearchParams] = useSearchParams()
  const submit = useSubmit()

  const [deletingUser, setDeletingUser] = useState<AppUser | null>(null)
  const [deletingMultiple, setDeletingMultiple] = useState<AppUser[]>([])

  useEffect(() => {
    if (!actionData) return
    if (actionData.success) {
      toast.success(actionData.message)
    } else {
      toast.error(actionData.message)
    }
  }, [actionData])

  const columns = useMemo(
    () =>
      createColumn<AppUser>({
        tableName: 'users',
        columnConfig: [
          {
            type: 'text',
            accessorKey: 'email',
            header: 'Email',
            fallback: 'No email',
            isBold: false,
          },
          {
            type: 'text',
            accessorKey: 'full_name',
            header: 'Name',
            fallback: '—',
          },
          {
            type: 'text',
            accessorKey: 'is_superuser',
            header: 'Role',
            fallback: 'User',
            isBold: false,
            format: (value) => (value ? 'Superuser' : 'User'),
          },
          {
            type: 'text',
            accessorKey: 'is_active',
            header: 'Status',
            fallback: 'Active',
            isBold: false,
            format: (value) => (value ? 'Active' : 'Inactive'),
          },
          {
            type: 'date',
            accessorKey: 'created_at',
            header: 'Created',
          },
        ],
        actionColumnConfig: {
          getItemId: (user) => user.id,
          onDelete: (user) => setDeletingUser(user),
        },
      }),
    [],
  )

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams)
    params.set('page', newPage.toString())
    setSearchParams(params)
  }

  const handleDeleteUser = () => {
    if (!deletingUser) return
    const formData = new FormData()
    formData.append('intent', 'delete')
    formData.append('userId', deletingUser.id)
    submit(formData, { method: 'post' })
    setDeletingUser(null)
  }

  const handleDeleteMultipleUsers = () => {
    if (deletingMultiple.length === 0) return
    const formData = new FormData()
    formData.append('intent', 'deleteMany')
    formData.append('ids', JSON.stringify(deletingMultiple.map((u) => u.id)))
    submit(formData, { method: 'post' })
    setDeletingMultiple([])
  }

  return (
    <div className="flex-1 p-6">
      <div className="space-y-6">
        <PageHeader
          title="Users"
          description="Create and manage user accounts."
          addButtonText="Add user"
          addButtonLink="/admin/users/new"
        />

        <DataTable
          data={loaderData?.docs || []}
          columns={columns}
          emptyMessage="No users found."
          onDeleteSelected={(selectedUsers) => setDeletingMultiple(selectedUsers)}
        />

        {(loaderData?.totalPages || 0) > 1 && (
          <TablePagination
            currentPage={loaderData?.page || 1}
            totalPages={loaderData?.totalPages || 1}
            onPageChange={handlePageChange}
          />
        )}
      </div>

      <DeleteDialog
        open={!!deletingUser}
        onOpenChange={(open) => !open && setDeletingUser(null)}
        title="Delete User"
        itemName={deletingUser?.email || ''}
        onConfirm={handleDeleteUser}
        onCancel={() => setDeletingUser(null)}
      />

      <DeleteDialog
        open={deletingMultiple.length > 0}
        onOpenChange={(open) => !open && setDeletingMultiple([])}
        title="Delete Users"
        itemName={`${deletingMultiple.length} user${deletingMultiple.length !== 1 ? 's' : ''}`}
        onConfirm={handleDeleteMultipleUsers}
        onCancel={() => setDeletingMultiple([])}
      />
    </div>
  )
}
