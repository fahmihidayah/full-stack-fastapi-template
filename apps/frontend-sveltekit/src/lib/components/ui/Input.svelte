<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements"
  import { cn } from "#lib/utils"

  type Props = HTMLInputAttributes & {
    value?: string | number | null
  }

  let {
    class: className,
    value = $bindable(""),
    type = "text",
    ...rest
  }: Props = $props()
</script>

<input
  {type}
  bind:value
  class={cn(
    "flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
    className,
  )}
  {...rest}
/>
