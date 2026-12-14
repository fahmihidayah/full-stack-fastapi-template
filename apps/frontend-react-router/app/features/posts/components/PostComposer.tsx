import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useBlocker, useFetcher, useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { CategoryPublic, PostPublic, PostStatus } from '~/client'
import { EMPTY_RICH_TEXT } from '~/components/RichText/nodes'
import { type RichTextChange, RichTextEditor } from '~/components/RichText/RichTextEditor'
import { Button } from '~/components/ui/button'
import { Label } from '~/components/ui/label'
import { LoadingButton } from '~/components/ui/loading-button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import * as m from '~/paraglide/messages.js'
import { DraftBadge } from './PostMeta'

const NO_CATEGORY = '__none__'

export type PostActionResult =
  | { success: true; post: PostPublic }
  | { success: false; error: string }

function TitleInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  const resize = useCallback(() => {
    const el = ref.current
    if (!el) {
      return
    }
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [])

  useLayoutEffect(() => {
    resize()
  }, [resize])

  return (
    <textarea
      ref={ref}
      rows={1}
      maxLength={255}
      value={value}
      aria-label={m.posts_title_label()}
      placeholder={m.posts_title_placeholder()}
      className="w-full resize-none overflow-hidden bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/50 md:text-4xl"
      onChange={(e) => {
        onChange(e.target.value.replace(/\n/g, ' '))
        resize()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          const editorEl = document.querySelector<HTMLElement>('[data-testid="post-editor"]')
          editorEl?.focus()
        }
      }}
    />
  )
}

export interface PostComposerProps {
  post?: PostPublic
  categories: CategoryPublic[]
  isSuperuser?: boolean
}

export function PostComposer({ post, categories, isSuperuser = false }: PostComposerProps) {
  const navigate = useNavigate()
  const fetcher = useFetcher<PostActionResult>()

  const [title, setTitle] = useState(post?.title ?? '')
  const [categoryId, setCategoryId] = useState(post?.category_id ?? NO_CATEGORY)
  const contentRef = useRef<string>(post?.content ?? EMPTY_RICH_TEXT)
  const [isEmpty, setIsEmpty] = useState(!post)
  const [pendingStatus, setPendingStatus] = useState<PostStatus | null>(null)
  const dirtyRef = useRef(false)
  const handledDataRef = useRef<PostActionResult | undefined>(undefined)

  const isPending = fetcher.state !== 'idle'

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (blocker.state !== 'blocked') {
      return
    }
    if (window.confirm(m.posts_unsaved_confirm())) {
      dirtyRef.current = false
      blocker.proceed()
    } else {
      blocker.reset()
    }
  }, [blocker])

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) {
        return
      }
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data || handledDataRef.current === fetcher.data) {
      return
    }
    handledDataRef.current = fetcher.data
    setPendingStatus(null)

    if (!fetcher.data.success) {
      toast.error(fetcher.data.error)
      return
    }

    const saved = fetcher.data.post
    dirtyRef.current = false

    if (saved.status === 'published') {
      toast.success(
        post?.status === 'published' ? m.posts_updated_success() : m.posts_published_success(),
      )
      navigate('/admin/posts')
    } else {
      toast.success(m.posts_draft_saved())
      if (!post) {
        navigate(`/admin/posts/${saved.id}`, { replace: true })
      }
    }
  }, [fetcher.state, fetcher.data, navigate, post])

  const handleEditorChange = useCallback((change: RichTextChange) => {
    if (change.content !== contentRef.current) {
      dirtyRef.current = true
    }
    contentRef.current = change.content
    setIsEmpty(change.isEmpty)
  }, [])

  const handleImageUpload = useCallback(async (file: File) => {
    const altText = file.name.replace(/\.[^.]+$/, '').slice(0, 255)
    const formData = new FormData()
    formData.append('file', file)
    if (altText) {
      formData.append('alt', altText)
    }
    const response = await fetch('/admin/media/upload', {
      method: 'POST',
      body: formData,
    })
    const data = (await response.json()) as {
      url?: string
      alt?: string
      width?: number | null
      height?: number | null
      errors?: { file?: string[] }
    }
    if (!response.ok || !data.url) {
      throw new Error(data.errors?.file?.[0] || 'Failed to upload image')
    }
    return {
      src: data.url,
      altText: data.alt || altText,
      width: data.width ?? null,
      height: data.height ?? null,
    }
  }, [])

  const handleSubmit = (targetStatus: PostStatus) => {
    if (!title.trim()) {
      toast.error(m.posts_title_required())
      return
    }
    if (targetStatus === 'published' && isEmpty) {
      toast.error(m.posts_content_required())
      return
    }
    setPendingStatus(targetStatus)
    const formData = new FormData()
    formData.set('title', title.trim())
    formData.set('content', contentRef.current)
    formData.set('status', targetStatus)
    formData.set('category_id', categoryId === NO_CATEGORY ? '' : categoryId)
    fetcher.submit(formData, { method: 'post' })
  }

  const isPublished = post?.status === 'published'

  return (
    <div className="max-full space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link to="/admin/posts">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              {m.posts_back_to_posts()}
            </Link>
          </Button>
          {!isPublished && <DraftBadge />}
        </div>

        <div className="flex items-center gap-2">
          <LoadingButton
            type="button"
            variant="outline"
            loading={isPending && pendingStatus === 'draft'}
            disabled={isPending}
            onClick={() => handleSubmit('draft')}
          >
            {isPublished ? m.posts_unpublish() : m.posts_save_draft()}
          </LoadingButton>
          <LoadingButton
            type="button"
            loading={isPending && pendingStatus === 'published'}
            disabled={isPending}
            onClick={() => handleSubmit('published')}
          >
            {isPublished ? m.posts_update() : m.posts_publish()}
          </LoadingButton>
        </div>
      </div>

      {categories.length === 0 && (
        <div className="rounded-md border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          {m.posts_no_categories()}
          {isSuperuser && (
            <>
              {' '}
              <Link
                to="/admin/categories"
                className="font-medium text-primary underline underline-offset-4"
              >
                {m.nav_admin()}
              </Link>
            </>
          )}
        </div>
      )}

      {categories.length > 0 && (
        <div className="flex items-center gap-3">
          <Label htmlFor="post-category" className="text-sm text-muted-foreground">
            {m.posts_category_label()}
          </Label>
          <Select
            value={categoryId}
            onValueChange={(value) => {
              dirtyRef.current = true
              setCategoryId(value)
            }}
          >
            <SelectTrigger id="post-category" className="w-[220px]">
              <SelectValue placeholder={m.posts_category_placeholder()} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CATEGORY}>{m.posts_no_category()}</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <TitleInput
        value={title}
        onChange={(next) => {
          dirtyRef.current = true
          setTitle(next)
        }}
      />

      <RichTextEditor
        initialContent={post?.content}
        onChange={handleEditorChange}
        onImageUpload={handleImageUpload}
        placeholder={m.posts_body_placeholder()}
        namespace="post-editor"
        testId="post-editor"
      />
    </div>
  )
}
