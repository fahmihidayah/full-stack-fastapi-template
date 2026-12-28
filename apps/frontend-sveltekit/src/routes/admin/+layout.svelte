<script lang="ts">
  import type { Snippet } from "svelte"
  import AppSidebar from "#lib/components/common/AppSidebar.svelte"
  import Footer from "#lib/components/common/Footer.svelte"
  import type { LayoutData } from "./$types"

  let { data, children }: { data: LayoutData; children: Snippet } = $props()
</script>

<div class="flex min-h-screen flex-col lg:flex-row">
  <AppSidebar user={data.user} />
  <div class="flex flex-1 flex-col">
    <main class="flex-1 p-6 md:p-8">
      <div class="mx-auto max-w-7xl">
        {@render children()}
      </div>
    </main>
    <Footer />
  </div>
</div>
