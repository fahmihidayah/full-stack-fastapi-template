<script lang="ts">
  import type { Snippet } from "svelte"
  import Footer from "./Footer.svelte"
  import LanguageSwitcher from "./LanguageSwitcher.svelte"
  import Logo from "./Logo.svelte"
  import ThemeToggle from "./ThemeToggle.svelte"

  let { children }: { children: Snippet } = $props()
</script>

<div class="grid min-h-svh lg:grid-cols-2">
  <div class="relative hidden flex-col items-center justify-center bg-muted p-10 lg:flex dark:bg-zinc-900">
    <a href="/" class="transition-opacity hover:opacity-80">
      <Logo variant="full" class="h-12" />
    </a>
  </div>
  <div class="flex flex-col gap-4 p-6 md:p-10">
    <div class="flex items-center justify-between gap-2">
      <a href="/" class="lg:hidden">
        <Logo variant="full" />
      </a>
      <div class="ml-auto flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
    </div>
    <div class="flex flex-1 items-center justify-center">
      <div class="w-full max-w-xs">
        {@render children()}
      </div>
    </div>
    <Footer />
  </div>
</div>
