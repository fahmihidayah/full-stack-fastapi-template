import { Briefcase, Home, Newspaper, Users } from "lucide-react"

import { SidebarAppearance } from "@/components/Common/Appearance"
import { SidebarLanguageSwitcher } from "@/components/Common/LanguageSwitcher"
import { Logo } from "@/components/Common/Logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"
import { type Item, Main } from "./Main"
import { User } from "./User"

export function AppSidebar() {
  const { user: currentUser } = useAuth()

  const baseItems: Item[] = [
    { icon: Home, title: m.nav_dashboard(), path: "/admin" },
    { icon: Briefcase, title: m.nav_items(), path: "/admin/items" },
    { icon: Newspaper, title: m.nav_posts(), path: "/admin/posts" },
  ]

  const items = currentUser?.is_superuser
    ? [
        ...baseItems,
        { icon: Users, title: m.nav_admin(), path: "/admin/users" },
      ]
    : baseItems

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-4 py-6 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <Logo variant="responsive" />
      </SidebarHeader>
      <SidebarContent>
        <Main items={items} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarLanguageSwitcher />
        <SidebarAppearance />
        <User user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
