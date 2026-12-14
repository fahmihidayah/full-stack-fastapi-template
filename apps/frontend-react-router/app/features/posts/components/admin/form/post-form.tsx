import { useCallback, useState } from 'react'
import { Link, useNavigation, useSubmit } from 'react-router'
import type { CategoryPublic, PostPublic } from '~/client'
import { RichTextEditor } from '~/components/RichText/RichTextEditor'
import type { ImageUploadHandler } from '~/components/RichText/ToolbarPlugin'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'

export interface PostFormProps {
  post?: PostPublic
  categories: CategoryPublic[]
  errors?: Record<string, string[] | undefined>
}

function normalizeInitialContent(content?: string | null): string | undefined {
  if (!content) return undefined
  try {
    const parsed = JSON.parse(content)
    if (parsed && typeof parsed === 'object' && 'root' in parsed) {
      return content
    }
  } catch {
    // Plain text fallback wrapped in a minimal Lexical root state
  }
  return JSON.stringify({
    root: {
      children: [
        {
          children: [
            {
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text: content,
              type: 'text',
              version: 1,
            },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          type: 'paragraph',
          version: 1,
        },
      ],
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  })
}

export function PostForm({ post, categories, errors }: PostFormProps) {
  const submit = useSubmit()
  const navigation = useNavigation()
  const saving = navigation.state !== 'idle'
  const initialContent = normalizeInitialContent(post?.content)
  const [content, setContent] = useState(initialContent ?? '')

  const handleImageUpload = useCallback<ImageUploadHandler>(async (file) => {
    const formData = new FormData()
    formData.append('file', file)
    const response = await fetch('/admin/media/upload', {
      method: 'POST',
      body: formData,
    })
    const payload = (await response.json()) as {
      url?: string
      alt?: string
      width?: number
      height?: number
      errors?: { file?: string[] }
    }
    if (!response.ok || !payload.url) {
      throw new Error(payload.errors?.file?.[0] || 'Failed to upload image')
    }
    return {
      src: payload.url,
      altText: payload.alt || file.name,
      width: payload.width,
      height: payload.height,
    }
  }, [])

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (saving) return
        const data = new FormData(event.currentTarget)
        data.set('content', content)
        submit(data, { method: 'post' })
      }}
    >
      <div className="flex justify-end gap-2">
        <Button variant="outline" asChild>
          <Link to="/admin/posts">Cancel</Link>
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save post'}
        </Button>
      </div>
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          defaultValue={post?.title ?? ''}
          required
          maxLength={255}
          placeholder="Post title"
          aria-invalid={!!errors?.title}
          aria-describedby={errors?.title ? 'title-error' : undefined}
        />
        {errors?.title?.[0] && (
          <p id="title-error" role="alert" className="text-sm text-destructive">
            {errors.title[0]}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="categoryId">Category (optional)</Label>
          <select
            id="categoryId"
            name="categoryId"
            defaultValue={post?.category_id ?? ''}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            aria-invalid={!!errors?.category_id}
          >
            <option value="">No category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <select
            id="status"
            name="status"
            defaultValue={post?.status ?? 'draft'}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Content</Label>
        <div className="rounded-lg border bg-card p-4">
          <RichTextEditor
            initialContent={initialContent}
            onChange={({ content: nextContent }) => setContent(nextContent)}
            onImageUpload={handleImageUpload}
            placeholder="Write your post..."
            ariaLabel="Post content"
          />
        </div>
        {errors?.content?.[0] && (
          <p id="content-error" role="alert" className="text-sm text-destructive">
            {errors.content[0]}
          </p>
        )}
      </div>
    </form>
  )
}
