<script lang="ts">
  import { page } from "$app/state"
  import { m } from "#lib/paraglide/messages"
</script>

<div class="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center">
  <div class="mb-4 text-6xl font-bold text-primary">{page.status}</div>
  <h1 class="mb-2 text-2xl font-semibold">
    {page.status === 404 ? m.error_oops() : m.error_title()}
  </h1>
  <p class="mb-6 max-w-md text-muted-foreground">
    {page.error?.message ||
      (page.status === 404 ? m.not_found_description() : m.error_description())}
  </p>
  <a
    href="/"
    class="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
  >
    {m.not_found_go_back()}
  </a>
</div>
