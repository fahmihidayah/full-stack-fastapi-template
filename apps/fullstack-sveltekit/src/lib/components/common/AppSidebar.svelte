<script lang="ts">
  import { goto } from "$app/navigation"
  import { page } from "$app/state"
  import {
    FileText,
    Home,
    LogOut,
    Menu,
    Settings,
    Users,
    X,
  } from "@lucide/svelte"
  import { signOut } from "#lib/auth-client"
  import { m } from "#lib/paraglide/messages"
  import type { UserPublic } from "#lib/server/auth-session"
  import { cn, getInitials } from "#lib/utils"
  import LanguageSwitcher from "./LanguageSwitcher.svelte"
  import Logo from "./Logo.svelte"
  import ThemeToggle from "./ThemeToggle.svelte"

  let { user }: { user: UserPublic } = $props()
  let mobileOpen = $state(false)

  const navItems = $derived([
    { title: m.nav_dashboard(), href: "/admin", icon: Home, exact: true },
    { title: m.nav_posts(), href: "/admin/posts", icon: FileText, exact: false },
    ...(user.is_superuser
      ? [{ title: m.nav_admin(), href: "/admin/users", icon: Users, exact: false }]
      : []),
    {
      title: m.nav_user_settings(),
      href: "/admin/settings",
      icon: Settings,
      exact: false,
    },
  ])

  function isActive(href: string, exact: boolean): boolean {
    const pathname = page.url.pathname
    return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
  }

  async function handleLogout() {
    await signOut()
    await goto("/login", { invalidateAll: true })
  }
</script>

<!-- Mobile header bar -->
<header class="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background px-4 lg:hidden">
  <div class="flex items-center gap-2">
    <button
      type="button"
      onclick={() => (mobileOpen = !mobileOpen)}
      aria-label="Toggle navigation"
      class="rounded-md p-1.5 hover:bg-accent"
    >
      {#if mobileOpen}
        <X class="size-5" />
      {:else}
        <Menu class="size-5" />
      {/if}
    </button>
    <a href="/admin">
      <Logo variant="full" />
    </a>
  </div>
  <div class="flex items-center gap-2">
    <LanguageSwitcher />
    <ThemeToggle />
  </div>
</header>

<!-- Mobile drawer -->
{#if mobileOpen}
  <div class="fixed inset-0 z-30 lg:hidden">
    <button
      type="button"
      aria-label="Close navigation"
      onclick={() => (mobileOpen = false)}
      class="fixed inset-0 bg-black/50"
    ></button>
    <aside class="relative z-10 flex h-full w-64 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div class="flex h-14 items-center border-b px-4">
        <a href="/admin" onclick={() => (mobileOpen = false)}>
          <Logo variant="full" />
        </a>
      </div>
      <nav class="flex-1 space-y-1 p-3">
        {#each navItems as item}
          {@const Icon = item.icon}
          <a
            href={item.href}
            onclick={() => (mobileOpen = false)}
            class={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive(item.href, item.exact)
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60",
            )}
          >
            <Icon class="size-4" />
            <span>{item.title}</span>
          </a>
        {/each}
      </nav>
      <div class="border-t p-3">
        <div class="mb-2 flex items-center gap-2.5 px-2 py-1">
          <div class="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
            {getInitials(user.full_name || user.email)}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{user.full_name || m.common_na()}</p>
            <p class="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onclick={handleLogout}
          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10"
        >
          <LogOut class="size-4" />
          <span>{m.nav_log_out()}</span>
        </button>
      </div>
    </aside>
  </div>
{/if}

<!-- Desktop sidebar -->
<aside class="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground lg:flex">
  <div class="flex h-14 items-center justify-between border-b px-4">
    <a href="/admin">
      <Logo variant="full" />
    </a>
  </div>
  <nav class="flex-1 space-y-1 p-3">
    {#each navItems as item}
      {@const Icon = item.icon}
      <a
        href={item.href}
        class={cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive(item.href, item.exact)
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60",
        )}
      >
        <Icon class="size-4" />
        <span>{item.title}</span>
      </a>
    {/each}
  </nav>
  <div class="border-t p-3 space-y-3">
    <div class="flex items-center justify-between gap-2 px-1">
      <LanguageSwitcher />
      <ThemeToggle />
    </div>
    <div class="flex items-center gap-2.5 px-2 py-1">
      <div class="flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
        {getInitials(user.full_name || user.email)}
      </div>
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium">{user.full_name || m.common_na()}</p>
        <p class="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
    </div>
    <button
      type="button"
      onclick={handleLogout}
      class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10"
    >
      <LogOut class="size-4" />
      <span>{m.nav_log_out()}</span>
    </button>
  </div>
</aside>
