import * as LucideReact from 'lucide-react'
import type { AdminConfig } from './types/admin-config'
import type { UserAdmin } from './types/user'

function isNotSuperuser(user: UserAdmin): boolean {
  return !user.roles?.includes('superuser')
}

export const Config: AdminConfig = {
  title: 'Admin',
  menus: [
    {
      slug: '/',
      label: 'Dashboard',
      icon: LucideReact.Home,
    },
    {
      slug: 'users',
      label: 'Users',
      icon: LucideReact.Users,
      hide: isNotSuperuser,
    },
    {
      slug: 'media',
      label: 'Media',
      icon: LucideReact.Images,
    },
    {
      slug: 'posts',
      label: 'Posts',
      icon: LucideReact.FileText,
    },
    {
      slug: 'categories',
      label: 'Categories',
      icon: LucideReact.Folder,
      hide: isNotSuperuser,
    },
  ],
}
