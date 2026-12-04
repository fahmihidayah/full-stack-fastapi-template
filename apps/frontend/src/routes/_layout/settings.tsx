import { createFileRoute } from "@tanstack/react-router"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import ChangePassword from "@/features/user/components/settings/ChangePassword"
import DeleteAccount from "@/features/user/components/settings/DeleteAccount"
import UserInformation from "@/features/user/components/settings/UserInformation"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/_layout/settings")({
  component: UserSettings,
  head: () => ({
    meta: [
      {
        title: m.settings_page_title(),
      },
    ],
  }),
})

function UserSettings() {
  const { user: currentUser } = useAuth()
  const tabsConfig = [
    {
      value: "my-profile",
      title: m.settings_tab_profile(),
      component: UserInformation,
    },
    {
      value: "password",
      title: m.settings_tab_password(),
      component: ChangePassword,
    },
    {
      value: "danger-zone",
      title: m.settings_tab_danger_zone(),
      component: DeleteAccount,
    },
  ]
  const finalTabs = currentUser?.is_superuser
    ? tabsConfig.slice(0, 3)
    : tabsConfig

  if (!currentUser) {
    return null
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {m.settings_heading()}
        </h1>
        <p className="text-muted-foreground">{m.settings_subheading()}</p>
      </div>

      <Tabs defaultValue="my-profile">
        <TabsList>
          {finalTabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.title}
            </TabsTrigger>
          ))}
        </TabsList>
        {finalTabs.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            <tab.component />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
