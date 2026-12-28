<script lang="ts">
  import { Languages } from "@lucide/svelte"
  import { m } from "#lib/paraglide/messages"
  import { getLocale, setLocale, type Locale } from "#lib/paraglide/runtime"

  let current = $state<Locale>(getLocale())

  async function handleChange(event: Event) {
    const target = event.currentTarget as HTMLSelectElement
    const next = target.value as Locale
    current = next
    await setLocale(next)
  }
</script>

<label class="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
  <Languages class="size-3.5 text-muted-foreground" />
  <span class="sr-only">{m.language_toggle()}</span>
  <select
    value={current}
    onchange={handleChange}
    aria-label={m.language_toggle()}
    class="bg-transparent outline-none cursor-pointer"
  >
    <option value="en">{m.language_en()}</option>
    <option value="id">{m.language_id()}</option>
  </select>
</label>
