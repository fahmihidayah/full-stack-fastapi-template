import { Check, Languages } from "lucide-react"

import { useLanguage } from "@/components/language-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { m } from "@/paraglide/messages"
import type { Locale } from "@/paraglide/runtime"

const getLocaleLabel = (locale: Locale): string => {
  switch (locale) {
    case "en":
      return m.language_en()
    case "id":
      return m.language_id()
  }
}

export const SidebarLanguageSwitcher = () => {
  const { isMobile } = useSidebar()
  const { locale, locales, setLocale } = useLanguage()

  return (
    <SidebarMenuItem>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            tooltip={m.language()}
            data-testid="language-button"
          >
            <Languages className="size-4 text-muted-foreground" />
            <span>{m.language()}</span>
            <span className="sr-only">{m.language_toggle()}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={isMobile ? "top" : "right"}
          align="end"
          className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
        >
          {locales.map((loc) => (
            <DropdownMenuItem
              key={loc}
              data-testid={`language-${loc}`}
              onClick={() => setLocale(loc)}
            >
              <Check
                className={`mr-2 h-4 w-4 ${
                  locale === loc ? "opacity-100" : "opacity-0"
                }`}
              />
              {getLocaleLabel(loc)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  )
}

export const LanguageSwitcher = () => {
  const { locale, locales, setLocale } = useLanguage()

  return (
    <div className="flex items-center justify-center">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button data-testid="language-button" variant="outline" size="icon">
            <Languages className="h-[1.2rem] w-[1.2rem]" />
            <span className="sr-only">{m.language_toggle()}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {locales.map((loc) => (
            <DropdownMenuItem
              key={loc}
              data-testid={`language-${loc}`}
              onClick={() => setLocale(loc)}
            >
              <Check
                className={`mr-2 h-4 w-4 ${
                  locale === loc ? "opacity-100" : "opacity-0"
                }`}
              />
              {getLocaleLabel(loc)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
