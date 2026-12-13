<script lang="ts">
  import { X } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  let {
    open = $bindable(false),
    title,
    description,
    children,
  }: {
    open: boolean
    title: string
    description?: string
    children: Snippet
  } = $props()

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) {
      open = false
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label="Close dialog"
      onclick={() => (open = false)}
      class="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
    ></button>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      class="relative z-10 w-full max-w-md rounded-lg border bg-background p-6 shadow-lg"
    >
      <div class="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 class="text-lg font-semibold leading-none">{title}</h2>
          {#if description}
            <p class="mt-1.5 text-sm text-muted-foreground">{description}</p>
          {/if}
        </div>
        <button
          type="button"
          onclick={() => (open = false)}
          aria-label="Close"
          class="rounded-sm opacity-70 transition-opacity hover:opacity-100"
        >
          <X class="size-4" />
        </button>
      </div>
      {@render children()}
    </div>
  </div>
{/if}
