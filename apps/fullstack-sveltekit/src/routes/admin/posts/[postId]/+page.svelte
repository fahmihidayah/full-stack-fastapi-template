<script lang="ts">
  import { enhance } from "$app/forms"
  import { ArrowLeft, Pencil, Trash2 } from "@lucide/svelte"
  import RichTextViewer from "#lib/components/rich-text/RichTextViewer.svelte"
  import Badge from "#lib/components/ui/Badge.svelte"
  import Button from "#lib/components/ui/Button.svelte"
  import Dialog from "#lib/components/ui/Dialog.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { PageData } from "./$types"

  let { data }: { data: PageData } = $props()
  let deleteOpen = $state(false)
</script>

<svelte:head>
  <title>{data.post.title}</title>
</svelte:head>

<article class="mx-auto max-w-3xl space-y-6">
  <div class="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
    <a
      href="/admin/posts"
      class="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft class="size-4" />
      <span>{m.posts_back_to_posts()}</span>
    </a>

    {#if data.canEdit}
      <div class="flex items-center gap-2">
        <a
          href="/admin/posts/{data.post.id}/edit"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-accent"
        >
          <Pencil class="size-4" />
          <span>{m.common_edit()}</span>
        </a>
        <Button variant="destructive" size="sm" onclick={() => (deleteOpen = true)}>
          <Trash2 class="size-4" />
          <span>{m.common_delete()}</span>
        </Button>
      </div>
    {/if}
  </div>

  <header class="space-y-3">
    <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>{m.posts_by({ name: data.post.author.name })}</span>
      <span>•</span>
      <span>{m.posts_reading_time({ minutes: String(data.post.reading_time) })}</span>
      {#if data.post.category}
        <Badge variant="secondary">{data.post.category.name}</Badge>
      {/if}
      {#if data.post.status === "draft"}
        <Badge variant="outline">{m.posts_status_draft()}</Badge>
      {/if}
    </div>
    <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">{data.post.title}</h1>
  </header>

  <RichTextViewer content={data.post.content} />
</article>

<Dialog bind:open={deleteOpen} title={m.posts_delete_title()}>
  <p class="text-sm text-muted-foreground">
    {m.posts_delete_description({ title: data.post.title })}
  </p>
  <form method="POST" action="?/delete" use:enhance class="mt-6 flex justify-end gap-2">
    <Button variant="ghost" onclick={() => (deleteOpen = false)}>{m.common_cancel()}</Button>
    <Button type="submit" variant="destructive">{m.common_delete()}</Button>
  </form>
</Dialog>
