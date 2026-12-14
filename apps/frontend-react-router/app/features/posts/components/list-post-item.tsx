import { Link } from 'react-router'
import type { PostPublic } from '~/client'
import { Card } from '~/components/ui/card'
import { formatDate } from '~/lib/utils'

interface IListPostItemProps {
  post: PostPublic
}

export function ListPostItem({ post }: IListPostItemProps) {
  return (
    <Link to={`/posts/${post.id}`} className="group">
      <Card className="h-full px-5 py-5 transition-all duration-200 hover:border-foreground hover:shadow-lg">
        <h3 className="line-clamp-2 text-base transition-colors group-hover:text-primary">
          {post.title}
        </h3>
        {post.created_at ? (
          <p className="text-xs text-muted-foreground">{formatDate(new Date(post.created_at))}</p>
        ) : null}
      </Card>
    </Link>
  )
}
