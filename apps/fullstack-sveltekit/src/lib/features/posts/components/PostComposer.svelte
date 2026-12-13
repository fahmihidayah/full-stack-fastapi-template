<script lang="ts">
  import { enhance } from "$app/forms"
  import { ArrowLeft } from "@lucide/svelte"
  import { toast } from "svelte-sonner"
  import RichTextEditor from "#lib/components/rich-text/RichTextEditor.svelte"
  import type { InsertImagePayload } from "#lib/components/rich-text/commands"
  import { EMPTY_RICH_TEXT } from "#lib/components/rich-text/nodes"
  import Button from "#lib/components/ui/Button.svelte"
  import type { CategoryPublic, PostStatus } from "#lib/features/posts/types"
  import { m } from "#lib/paraglide/messages"

  let {
    mode,
    initialTitle = "",
    initialContent = null,
    initialCategoryId = null,
    initialStatus = "draft",
    categories,
    errorMessage = null,
  }: {
    mode: "create" | "edit"
    initialTitle?: string
    initialContent?: string | null
    initialCategoryId?: string | null
    initialStatus?: PostStatus
    categories: CategoryPublic[]
    errorMessage?: string | null
  } = $props()

  let title = $state("")
  let categoryId = $state("")
  let content = $state(EMPTY_RICH_TEXT)
  let contentEmpty = $state(true)
  let targetStatus = $state<PostStatus>("draft")
  let submitting = $state(false)

  $effect.pre(() => {
    title = initialTitle
    categoryId = initialCategoryId ?? ""
    content = initialContent ?? EMPTY_RICH_TEXT
    contentEmpty = !initialContent
    targetStatus = initialStatus
  })

  $effect(() => {
    if (errorMessage) {
      toast.error(errorMessage)
    }
  })

  async function handleImageUpload(file: File): Promise<InsertImagePayload | null> {
    const formData = new FormData()
    formData.append("file", file)
    const response = await fetch("/api/media", {
      method: "POST",
      body: formData,
    })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      throw new Error(data.message || "Image upload failed")
    }
    const uploaded = (await response.json()) as { url: string; altText?: string }
    return {
      src: uploaded.url,
      altText: uploaded.altText || file.name,
    }
  }

  function submitWithStatus(status: PostStatus) {
    if (!title.trim()) {
      toast.error(m.posts_title_required())
      return
    }
    if (status === "published" && contentEmpty) {
      toast.error(m.posts_content_required())
      return
    }
    targetStatus = status
    const formEl = document.getElementById("post-composer-form") as HTMLFormElement | null
    formEl?.requestSubmit()
  }
</script>

<form
  id="post-composer-form"
  method="POST"
  use:enhance={() => {
    submitting = true
    return async ({ update }) => {
      submitting = false
      await update()
    }
  }}
  class="mx-auto max-w-3xl space-y-6"
>
  <input type="hidden" name="content" value={content} />
  <input type="hidden" name="status" value={targetStatus} />

  <div class="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
    <a
      href="/admin/posts"
      class="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft class="size-4" />
      <span>{m.posts_back_to_posts()}</span>
    </a>

    <div class="flex items-center gap-2">
      <select
        name="category_id"
        bind:value={categoryId}
        aria-label={m.posts_category_label()}
        class="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none"
      >
        <option value="">{m.posts_no_category()}</option>
        {#each categories as cat (cat.id)}
          <option value={cat.id}>{cat.name}</option>
        {/each}
      </select>

      <Button
        variant="outline"
        loading={submitting && targetStatus === "draft"}
        disabled={submitting}
        onclick={() => submitWithStatus("draft")}
      >
        {initialStatus === "published" && mode === "edit"
          ? m.posts_unpublish()
          : m.posts_save_draft()}
      </Button>

      <Button
        loading={submitting && targetStatus === "published"}
        disabled={submitting}
        onclick={() => submitWithStatus("published")}
      >
        {initialStatus === "published" && mode === "edit"
          ? m.posts_update()
          : m.posts_publish()}
      </Button>
    </div>
  </div>

  <div>
    <input
      type="text"
      name="title"
      bind:value={title}
      placeholder={m.posts_title_placeholder()}
      aria-label={m.posts_title_label()}
      data-testid="post-title-input"
      required
      class="w-full bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/50 sm:text-4xl"
    />
  </div>

  <RichTextEditor
    {initialContent}
    placeholder={m.posts_body_placeholder()}
    onImageUpload={handleImageUpload}
    onChange={(change) => {
      content = change.content
      contentEmpty = change.isEmpty
    }}
  />
</form>
