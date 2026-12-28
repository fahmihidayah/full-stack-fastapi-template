<script lang="ts">
  import { m } from "#lib/paraglide/messages"

  const year = new Date().getFullYear()
</script>

<footer class="border-t py-4 px-6">
  <div class="flex flex-col items-center justify-between gap-2 sm:flex-row">
    <p class="text-sm text-muted-foreground">
      {m.footer_copyright({ year: String(year) })}
    </p>
  </div>
</footer>
