export type PostStatus = "draft" | "published"

export interface PostAuthor {
  id: string
  name: string
}

export interface PostCategory {
  id: string
  name: string
  slug: string
}

export interface PostSummary {
  id: string
  title: string
  excerpt: string | null
  reading_time: number
  status: PostStatus
  category_id: string | null
  author_id: string
  created_at: string | null
  updated_at: string | null
  published_at: string | null
  author: PostAuthor
  category: PostCategory | null
}

export interface PostPublic extends PostSummary {
  content: string
}

export interface PostsPublic {
  data: PostSummary[]
  count: number
}

export interface CategoryPublic {
  id: string
  name: string
  slug: string
  description: string | null
  created_at: string | null
}

export interface CategoriesPublic {
  data: CategoryPublic[]
  count: number
}
