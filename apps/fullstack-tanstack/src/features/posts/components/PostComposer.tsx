import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useBlocker, useNavigate } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { EMPTY_RICH_TEXT } from "@/components/RichText/nodes"
import {
  type RichTextChange,
  RichTextEditor,
} from "@/components/RichText/RichTextEditor"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { LoadingButton } from "@/components/ui/loading-button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { uploadMediaFn } from "@/features/media/server/media.functions"
import {
  categoriesQueryOptions,
  categoryKeys,
  postKeys,
} from "@/features/posts/queries"
import {
  createPostFn,
  updatePostFn,
} from "@/features/posts/server/posts.functions"
import type { PostPublic, PostStatus } from "@/features/posts/types"
import useAuth from "@/features/user/hooks/useAuth"
import useCustomToast from "@/hooks/useCustomToast"
import { m } from "@/paraglide/messages"
import { handleError } from "@/utils"
import { DraftBadge } from "./PostMeta"

const NO_CATEGORY = "__none__"

function TitleInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [])

  return (
    <textarea
      ref={ref}
      rows={1}
      maxLength={255}
      value={value}
      aria-label={m.posts_title_label()}
      placeholder={m.posts_title_placeholder()}
      className="w-full resize-none overflow-hidden bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/50 md:text-4xl"
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault()
          const editorEl = document.querySelector<HTMLElement>(
            '[data-testid="post-editor"]',
          )
          editorEl?.focus()
        }
      }}
    />
  )
}

export function PostComposer({ post }: { post?: PostPublic }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const { data: categories } = useQuery(categoriesQueryOptions())

  const [title, setTitle] = useState(post?.title ?? "")
  const [categoryId, setCategoryId] = useState(post?.category_id ?? NO_CATEGORY)
  const contentRef = useRef<string>(post?.content ?? EMPTY_RICH_TEXT)
  const [isEmpty, setIsEmpty] = useState(!post)
  const [pendingStatus, setPendingStatus] = useState<PostStatus | null>(null)
  const dirtyRef = useRef(false)

  useBlocker({
    shouldBlockFn: () => {
      if (!dirtyRef.current) {
        return false
      }
      return !window.confirm(m.posts_unsaved_confirm())
    },
    enableBeforeUnload: () => dirtyRef.current,
  })

  const mutation = useMutation({
    mutationFn: async (targetStatus: PostStatus) => {
      const resolvedCategory = categoryId === NO_CATEGORY ? null : categoryId
      const trimmedTitle = title.trim()
      if (post) {
        return updatePostFn({
          data: {
            id: post.id,
            body: {
              title: trimmedTitle,
              content: contentRef.current,
              status: targetStatus,
              category_id: resolvedCategory,
            },
          },
        })
      }
      return createPostFn({
        data: {
          title: trimmedTitle,
          content: contentRef.current,
          status: targetStatus,
          category_id: resolvedCategory,
        },
      })
    },
    onSuccess: (saved) => {
      dirtyRef.current = false
      queryClient.setQueryData(postKeys.detail(saved.id), saved)
      if (saved.status === "published") {
        showSuccessToast(
          post?.status === "published"
            ? m.posts_updated_success()
            : m.posts_published_success(),
        )
        navigate({ to: "/admin/posts/$postId", params: { postId: saved.id } })
      } else {
        showSuccessToast(m.posts_draft_saved())
        if (!post) {
          navigate({
            to: "/admin/posts/$postId/edit",
            params: { postId: saved.id },
            replace: true,
          })
        }
      }
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      setPendingStatus(null)
      queryClient.invalidateQueries({ queryKey: postKeys.all })
      queryClient.invalidateQueries({ queryKey: categoryKeys.all })
    },
  })

  const handleEditorChange = useCallback((change: RichTextChange) => {
    if (change.content !== contentRef.current) {
      dirtyRef.current = true
    }
    contentRef.current = change.content
    setIsEmpty(change.isEmpty)
  }, [])

  const handleImageUpload = useCallback(async (file: File) => {
    const altText = file.name.replace(/\.[^.]+$/, "").slice(0, 255)
    const formData = new FormData()
    formData.append("file", file)
    if (altText) {
      formData.append("alt_text", altText)
    }
    const data = await uploadMediaFn({ data: formData })
    if (!data.url) {
      return null
    }
    return {
      src: data.url,
      altText: data.alt_text ?? altText,
      width: data.width ?? null,
      height: data.height ?? null,
    }
  }, [])

  const handleSubmit = (targetStatus: PostStatus) => {
    if (!title.trim()) {
      showErrorToast(m.posts_title_required())
      return
    }
    if (targetStatus === "published" && isEmpty) {
      showErrorToast(m.posts_content_required())
      return
    }
    setPendingStatus(targetStatus)
    mutation.mutate(targetStatus)
  }

  const isPublished = post?.status === "published"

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
            loading={mutation.isPending && pendingStatus === "draft"}
            disabled={mutation.isPending}
            onClick={() => handleSubmit("draft")}
          >
            {isPublished ? m.posts_unpublish() : m.posts_save_draft()}
          </LoadingButton>
          <LoadingButton
            type="button"
            loading={mutation.isPending && pendingStatus === "published"}
            disabled={mutation.isPending}
            onClick={() => handleSubmit("published")}
          >
            {isPublished ? m.posts_update() : m.posts_publish()}
          </LoadingButton>
        </div>
      </div>

      {categories && categories.data.length === 0 && (
        <div className="rounded-md border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          {m.posts_no_categories()}
          {user?.is_superuser && (
            <>
              {" "}
              <Link
                to="/admin/users"
                className="font-medium text-primary underline underline-offset-4"
              >
                {m.nav_admin()}
              </Link>
            </>
          )}
        </div>
      )}

      {categories && categories.data.length > 0 && (
        <div className="flex items-center gap-3">
          <Label
            htmlFor="post-category"
            className="text-sm text-muted-foreground"
          >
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
              <SelectItem value={NO_CATEGORY}>
                {m.posts_no_category()}
              </SelectItem>
              {categories.data.map((cat) => (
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
