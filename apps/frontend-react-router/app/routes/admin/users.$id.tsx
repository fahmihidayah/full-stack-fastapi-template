import { useActionData, useLoaderData } from 'react-router'
import { updateUserAction } from '~/features/users/actions/update-user-action'
import { EditUserForm } from '~/features/users/components/admin/edit-user-form'
import { getUserByIdLoader } from '~/features/users/loaders/get-user-by-id-loader'
import { requireSuperuser } from '~/features/users/middlewares'
import type { Route } from './+types/users.$id'

export const middleware: Route.MiddlewareFunction[] = [requireSuperuser]

export async function loader(args: Route.LoaderArgs) {
  const response = await getUserByIdLoader(args)
  if (!response.data) {
    throw new Response('User not found', { status: 404 })
  }
  return {
    ...response,
    data: response.data,
  }
}

export async function action(args: Route.ActionArgs) {
  return updateUserAction(args)
}

export default function EditUserPage() {
  const response = useLoaderData<typeof loader>()
  const actionData = useActionData<typeof action>()

  return (
    <div className="container mx-auto flex w-full flex-col gap-5 p-5">
      <h3 className="text-2xl">Edit User</h3>
      <EditUserForm user={response.data} errors={actionData?.errors} />
    </div>
  )
}
