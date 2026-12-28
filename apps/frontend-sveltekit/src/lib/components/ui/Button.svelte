<script lang="ts">
  import { cva, type VariantProps } from "class-variance-authority"
  import type { Snippet } from "svelte"
  import type { HTMLButtonAttributes } from "svelte/elements"
  import { cn } from "#lib/utils"

  export const buttonVariants = cva(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
    {
      variants: {
        variant: {
          default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
          destructive:
            "bg-destructive text-white shadow-xs hover:bg-destructive/90",
          outline:
            "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground",
          secondary:
            "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
          ghost: "hover:bg-accent hover:text-accent-foreground",
          link: "text-primary underline-offset-4 hover:underline",
        },
        size: {
          default: "h-9 px-4 py-2",
          sm: "h-8 rounded-md gap-1.5 px-3",
          lg: "h-10 rounded-md px-6",
          icon: "size-9",
        },
      },
      defaultVariants: {
        variant: "default",
        size: "default",
      },
    },
  )

  type Props = HTMLButtonAttributes &
    VariantProps<typeof buttonVariants> & {
      loading?: boolean
      children?: Snippet
    }

  let {
    class: className,
    variant = "default",
    size = "default",
    loading = false,
    disabled = false,
    type = "button",
    children,
    ...rest
  }: Props = $props()
</script>

<button
  {type}
  disabled={disabled || loading}
  class={cn(buttonVariants({ variant, size }), className)}
  {...rest}
>
  {#if loading}
    <span
      class="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden="true"
    ></span>
  {/if}
  {#if children}
    {@render children()}
  {/if}
</button>
