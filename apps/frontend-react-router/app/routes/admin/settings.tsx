import { Link } from 'react-router'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { userContext } from '~/features/users/contexts'
import type { Route } from './+types/settings'

export function meta() {
  return [
    { title: 'Settings - Admin' },
    { name: 'description', content: 'Manage your account settings' },
  ]
}

export async function loader({ context }: Route.LoaderArgs) {
  const authSession = context.get(userContext)
  return { user: authSession.user }
}

export default function Settings({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData

  if (!user) {
    return null
  }

  return (
    <div className="flex-1 p-6">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground">Manage your account settings and preferences</p>
          </div>
          <Button asChild>
            <Link to="/account/settings">Open Full Account Settings</Link>
          </Button>
        </div>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Profile Summary</CardTitle>
              <CardDescription>Your current FastAPI account details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name</Label>
                <Input id="name" value={user.full_name || ''} disabled readOnly />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={user.email} disabled readOnly />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Access Level</Label>
                <Input
                  id="role"
                  value={user.is_superuser ? 'Superuser' : 'Standard User'}
                  disabled
                  readOnly
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
