<script lang="ts">
  import { cva, type VariantProps } from "class-variance-authority"
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"
  import { cn } from "#lib/utils"

  const badgeVariants = cva(
    "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 transition-[color,box-shadow]",
    {
      variants: {
        variant: {
          default: "border-transparent bg-primary text-primary-foreground",
          secondary: "border-transparent bg-secondary text-secondary-foreground",
          destructive: "border-transparent bg-destructive text-white",
          outline: "text-foreground",
        },
      },
      defaultVariants: {
        variant: "default",
      },
    },
  )

  type Props = HTMLAttributes<HTMLSpanElement> &
    VariantProps<typeof badgeVariants> & {
      children?: Snippet
    }

  let {
    class: className,
    variant = "default",
    children,
    ...rest
  }: Props = $props()
</script>

<span class={cn(badgeVariants({ variant }), className)} {...rest}>
  {#if children}
    {@render children()}
  {/if}
</span>
