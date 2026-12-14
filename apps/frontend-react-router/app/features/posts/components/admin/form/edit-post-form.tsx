import type { PostPublic } from '~/client'
import { PostForm, type PostFormProps } from './post-form'

export function EditPostForm(props: PostFormProps & { post: PostPublic }) {
  return <PostForm key={props.post.id} {...props} />
}
