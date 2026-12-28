<script lang="ts">
  import { ArrowRight, Layers, Shield, Sparkles } from "@lucide/svelte"
  import Footer from "#lib/components/common/Footer.svelte"
  import LanguageSwitcher from "#lib/components/common/LanguageSwitcher.svelte"
  import Logo from "#lib/components/common/Logo.svelte"
  import ThemeToggle from "#lib/components/common/ThemeToggle.svelte"
  import Badge from "#lib/components/ui/Badge.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { LayoutData } from "./$types"

  let { data }: { data: LayoutData } = $props()
</script>

<div class="flex min-h-screen flex-col bg-background">
  <header class="border-b">
    <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
      <a href="/">
        <Logo variant="full" />
      </a>
      <div class="flex items-center gap-3">
        <LanguageSwitcher />
        <ThemeToggle />
        {#if data.user}
          <a
            href="/admin"
            class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {m.landing_cta_dashboard()}
          </a>
        {:else}
          <a
            href="/login"
            class="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium hover:bg-accent"
          >
            {m.login_submit()}
          </a>
          <a
            href="/signup"
            class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {m.landing_cta_get_started()}
          </a>
        {/if}
      </div>
    </div>
  </header>

  <main class="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-20">
    <div class="mx-auto max-w-3xl text-center">
      <Badge variant="secondary" class="mb-4">{m.landing_badge()}</Badge>
      <h1 class="text-4xl font-bold tracking-tight sm:text-5xl">
        {m.landing_hero_title()}
      </h1>
      <p class="mt-4 text-lg text-muted-foreground">
        SvelteKit 2 + Svelte 5 + Vanilla Lexical + Tailwind v4 starter wired to FastAPI and Go backends.
      </p>
      <div class="mt-8 flex flex-wrap items-center justify-center gap-3">
        <a
          href={data.user ? "/admin" : "/signup"}
          class="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <span>{data.user ? m.landing_cta_dashboard() : m.landing_cta_get_started()}</span>
          <ArrowRight class="size-4" />
        </a>
        <a
          href="/admin"
          class="inline-flex h-10 items-center rounded-md border px-6 text-sm font-medium hover:bg-accent"
        >
          {m.landing_cta_admin()}
        </a>
      </div>
    </div>

    <div class="mt-16 grid gap-6 md:grid-cols-3">
      <div class="rounded-lg border bg-card p-6">
        <Shield class="mb-3 size-6 text-primary" />
        <h2 class="font-semibold">{m.landing_feature_admin_title()}</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          {m.landing_feature_admin_description()}
        </p>
      </div>
      <div class="rounded-lg border bg-card p-6">
        <Layers class="mb-3 size-6 text-primary" />
        <h2 class="font-semibold">{m.landing_feature_stack_title()}</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          SvelteKit SSR, OpenAPI TypeScript SDK, httpOnly JWT cookies, and Vanilla Lexical wired end to end.
        </p>
      </div>
      <div class="rounded-lg border bg-card p-6">
        <Sparkles class="mb-3 size-6 text-primary" />
        <h2 class="font-semibold">{m.landing_feature_custom_title()}</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          {m.landing_feature_custom_description()}
        </p>
      </div>
    </div>
  </main>

  <Footer />
</div>
