<script lang="ts">
  import { m } from "#lib/paraglide/messages"
  import type { LayoutData } from "./$types"

  let { data }: { data: LayoutData } = $props()
</script>

<svelte:head>
  <title>{m.dashboard_page_title()}</title>
</svelte:head>

<div class="space-y-4">
  <div>
    <h1 class="text-2xl font-bold tracking-tight">
      {m.dashboard_greeting({ name: data.user.full_name || data.user.email })}
    </h1>
    <p class="text-muted-foreground">{m.dashboard_welcome()}</p>
  </div>
</div>
