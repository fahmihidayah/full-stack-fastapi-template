<script lang="ts">
  import "../app.css"
  import { ModeWatcher } from "mode-watcher"
  import type { Snippet } from "svelte"
  import { Toaster } from "svelte-sonner"
  import type { LayoutData } from "./$types"

  let { data, children }: { data: LayoutData; children: Snippet } = $props()
</script>

<svelte:head>
  <title>{data.projectName}</title>
</svelte:head>

<ModeWatcher defaultMode="dark" />
<Toaster richColors closeButton />

{@render children()}
