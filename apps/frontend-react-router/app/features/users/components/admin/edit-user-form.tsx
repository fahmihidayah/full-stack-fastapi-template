import { Button } from '~/components/ui/button'
import { ErrorDisplay } from '~/components/ui/error-display'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import type { AppUser } from '~/features/users/types'
import type { ErrorType } from '~/lib/types'

interface EditUserFormProps {
  user: AppUser
  errors?: ErrorType
}

export function EditUserForm({ user, errors }: EditUserFormProps) {
  return (
    <>
      {errors && <ErrorDisplay errors={errors} />}
      <form method="post" className="space-y-4">
        <div className="flex flex-row justify-end">
          <Button type="submit">Save</Button>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Full Name</Label>
          <Input
            id="name"
            name="name"
            type="text"
            placeholder="User name"
            defaultValue={user.full_name || ''}
            required
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="user@example.com"
            defaultValue={user.email || ''}
            required
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">New Password (optional)</Label>
          <Input
            id="password"
            name="password"
            type="password"
            placeholder="Leave blank to keep current password"
            minLength={8}
          />
        </div>

        <div className="flex items-center gap-6 pt-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_superuser"
              defaultChecked={user.is_superuser}
              className="size-4"
            />
            <span>Superuser</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_active"
              defaultChecked={user.is_active}
              className="size-4"
            />
            <span>Active</span>
          </label>
        </div>
      </form>
    </>
  )
}
