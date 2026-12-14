import { Calendar, LogIn, Mail, User2 } from 'lucide-react'
import { useRouteLoaderData } from 'react-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import type { loader as adminLoader } from '../admin'

export function meta() {
  return [
    { title: 'Admin - Dashboard' },
    { name: 'description', content: 'Manage your content and account' },
  ]
}

export default function DashboardIndex() {
  const parentData = useRouteLoaderData<typeof adminLoader>('admin-layout')
  const user = parentData?.user

  if (!user) {
    return null
  }

  const displayName = user.full_name || user.email

  return (
    <div className="flex-1 p-6">
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Welcome back, {displayName}!</h1>
          <p className="mt-2 text-muted-foreground">
            Here's what's happening with your account today.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Account Status</CardTitle>
              <User2 />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{user.is_active ? 'Active' : 'Inactive'}</div>
              <p className="text-xs text-muted-foreground">
                {user.is_superuser ? 'Superuser access enabled' : 'Standard user account'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Email</CardTitle>
              <Mail />
            </CardHeader>
            <CardContent>
              <div className="truncate text-2xl font-bold">{user.email}</div>
              <p className="text-xs text-muted-foreground">Your account email</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Member Since</CardTitle>
              <Calendar />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {user.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}
              </div>
              <p className="text-xs text-muted-foreground">Account creation date</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Account Details</CardTitle>
            <CardDescription>Your account information and settings</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium text-muted-foreground">User ID</p>
                <p className="mt-1 font-mono text-sm">{user.id}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Full Name</p>
                <p className="mt-1 text-sm">{user.full_name || '—'}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Email Address</p>
                <p className="mt-1 text-sm">{user.email}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Role</p>
                <p className="mt-1 text-sm">{user.is_superuser ? 'Superuser' : 'User'}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Your latest account activity</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <div className="flex size-8 items-center justify-center rounded-full bg-primary/10">
                    <LogIn />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Signed in</p>
                    <p className="text-xs text-muted-foreground">Successfully logged in</p>
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">Just now</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
