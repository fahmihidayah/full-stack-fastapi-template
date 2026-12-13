<script lang="ts">
  import { mode } from "mode-watcher"
  import { cn } from "#lib/utils"

  let {
    variant = "full",
    class: className = "",
  }: {
    variant?: "full" | "icon"
    class?: string
  } = $props()

  const isDark = $derived(mode.current === "dark")
  const src = $derived(
    variant === "full"
      ? isDark
        ? "/assets/images/fastapi-logo-light.svg"
        : "/assets/images/fastapi-logo.svg"
      : isDark
        ? "/assets/images/fastapi-icon-light.svg"
        : "/assets/images/fastapi-icon.svg",
  )
</script>

<img
  {src}
  alt="Logo"
  class={cn(variant === "full" ? "h-6 w-auto" : "size-5", className)}
/>
