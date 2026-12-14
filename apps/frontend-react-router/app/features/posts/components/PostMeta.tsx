import { Badge } from '~/components/ui/badge'
import { cn } from '~/lib/utils'
import * as m from '~/paraglide/messages.js'

export function DraftBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400',
        className,
      )}
    >
      {m.posts_status_draft()}
    </Badge>
  )
}
