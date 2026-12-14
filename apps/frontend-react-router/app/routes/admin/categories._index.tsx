import { useEffect, useMemo, useState } from 'react'
import { useActionData, useLoaderData, useSearchParams, useSubmit } from 'react-router'
import { toast } from 'sonner'
import type { CategoryPublic } from '~/client'
import createColumn from '~/features/admin/components/table/column/create-column'
import {
  DataTable,
  DeleteDialog,
  PageHeader,
  TablePagination,
} from '~/features/admin/components/table/table-list'
import { deleteCategoryAction } from '~/features/categories/actions/delete-category-action'
import { deleteManyCategoriesAction } from '~/features/categories/actions/delete-many-categories-action'
import { getCategoriesLoader } from '~/features/categories/loaders/get-categories-loader'
import { requireSuperuser } from '~/features/users/middlewares'
import type { Route } from './+types/categories._index'

export const middleware: Route.MiddlewareFunction[] = [requireSuperuser]

export function loader({ request }: Route.LoaderArgs) {
  return getCategoriesLoader(request)
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData()
  const intent = formData.get('intent')

  if (intent === 'delete') {
    const id = formData.get('id')
    return typeof id === 'string'
      ? deleteCategoryAction(request, id)
      : { success: false, message: 'Category ID is required' }
  }

  if (intent === 'deleteMany') {
    const value = formData.get('ids')
    const ids: unknown = JSON.parse(typeof value === 'string' ? value : '[]')
    return Array.isArray(ids) && ids.every((id) => typeof id === 'string')
      ? deleteManyCategoriesAction(request, ids)
      : { success: false, message: 'Invalid category IDs' }
  }

  return { success: false, message: 'Invalid action' }
}

export function meta() {
  return [
    { title: 'Categories - Dashboard' },
    { name: 'description', content: 'Manage post categories' },
  ]
}

export default function CategoriesPage() {
  const data = useLoaderData<typeof loader>()
  const actionData = useActionData<typeof action>()
  const [searchParams, setSearchParams] = useSearchParams()
  const submit = useSubmit()
  const [deleting, setDeleting] = useState<CategoryPublic[]>([])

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
      createColumn<CategoryPublic>({
        tableName: 'categories',
        columnConfig: [
          {
            type: 'text',
            accessorKey: 'name',
            header: 'Name',
            fallback: 'Untitled',
          },
          {
            type: 'text',
            accessorKey: 'slug',
            header: 'Slug',
            fallback: '—',
            isBold: false,
          },
          {
            type: 'date',
            accessorKey: 'created_at',
            header: 'Created',
          },
        ],
        actionColumnConfig: {
          getItemId: (category) => category.id,
          onDelete: (category) => setDeleting([category]),
        },
      }),
    [],
  )

  const handlePageChange = (page: number) => {
    const params = new URLSearchParams(searchParams)
    params.set('page', String(page))
    setSearchParams(params)
  }

  const handleConfirmDelete = () => {
    if (deleting.length === 0) return
    const formData = new FormData()
    formData.set('intent', deleting.length === 1 ? 'delete' : 'deleteMany')
    if (deleting.length === 1) {
      formData.set('id', deleting[0].id)
    } else {
      formData.set('ids', JSON.stringify(deleting.map((category) => category.id)))
    }
    submit(formData, { method: 'post' })
    setDeleting([])
  }

  return (
    <div className="flex-1 p-6">
      <div className="space-y-6">
        <PageHeader
          title="Categories"
          description="Create and manage categories for your posts."
          addButtonText="Add category"
          addButtonLink="/admin/categories/new"
        />

        <DataTable
          data={data.docs}
          columns={columns}
          emptyMessage="No categories found."
          onDeleteSelected={setDeleting}
        />

        {data.totalPages > 1 && (
          <TablePagination
            currentPage={data.page}
            totalPages={data.totalPages}
            onPageChange={handlePageChange}
          />
        )}
      </div>

      <DeleteDialog
        open={deleting.length > 0}
        onOpenChange={(open) => !open && setDeleting([])}
        title={deleting.length === 1 ? 'Delete Category' : 'Delete Categories'}
        itemName={deleting.length === 1 ? deleting[0].name : `${deleting.length} categories`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleting([])}
      />
    </div>
  )
}
