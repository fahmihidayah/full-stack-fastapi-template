<script lang="ts">
  import { Moon, Sun } from "@lucide/svelte"
  import { mode, toggleMode } from "mode-watcher"
  import Button from "#lib/components/ui/Button.svelte"
  import { m } from "#lib/paraglide/messages"
</script>

<Button
  variant="outline"
  size="icon"
  onclick={toggleMode}
  aria-label={m.appearance_toggle()}
  title={m.appearance_toggle()}
>
  {#if mode.current === "dark"}
    <Sun class="size-4" />
  {:else}
    <Moon class="size-4" />
  {/if}
</Button>
