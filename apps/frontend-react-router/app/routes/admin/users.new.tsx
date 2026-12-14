import { redirect, useActionData } from 'react-router'
import { createUserAction } from '~/features/users/actions/create-user-action'
import { NewUserForm } from '~/features/users/components/admin/new-user-form'
import { requireSuperuser } from '~/features/users/middlewares'
import type { Route } from './+types/users.new'

export const middleware: Route.MiddlewareFunction[] = [requireSuperuser]

export async function action(args: Route.ActionArgs) {
  const result = await createUserAction(args)
  if (result.success) {
    return redirect('/admin/users')
  }
  return result
}

export default function AddUserPage() {
  const actionData = useActionData<typeof action>()

  return (
    <div className="container mx-auto flex w-full flex-col gap-5 p-5">
      <h3 className="text-2xl">Add New User</h3>
      <NewUserForm errors={actionData?.error} />
    </div>
  )
}
