<script lang="ts">
  import { Eye, EyeOff } from "@lucide/svelte"
  import type { HTMLInputAttributes } from "svelte/elements"
  import { cn } from "#lib/utils"

  type Props = Omit<HTMLInputAttributes, "type"> & {
    value?: string
  }

  let { class: className, value = $bindable(""), ...rest }: Props = $props()
  let show = $state(false)
</script>

<div class="relative">
  <input
    type={show ? "text" : "password"}
    bind:value
    class={cn(
      "flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 pr-10 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
      className,
    )}
    {...rest}
  />
  <button
    type="button"
    tabindex={-1}
    onclick={() => (show = !show)}
    aria-label={show ? "Hide password" : "Show password"}
    class="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
  >
    {#if show}
      <EyeOff class="size-4" />
    {:else}
      <Eye class="size-4" />
    {/if}
  </button>
</div>
