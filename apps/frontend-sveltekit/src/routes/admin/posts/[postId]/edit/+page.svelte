<script lang="ts">
  import PostComposer from "#lib/features/posts/components/PostComposer.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { ActionData, PageData } from "./$types"

  let { data, form }: { data: PageData; form: ActionData } = $props()
</script>

<svelte:head>
  <title>{m.posts_edit_page_title()}</title>
</svelte:head>

<PostComposer
  mode="edit"
  initialTitle={data.post.title}
  initialContent={data.post.content}
  initialCategoryId={data.post.category_id}
  initialStatus={data.post.status}
  categories={data.categories}
  errorMessage={form?.error ?? null}
/>
