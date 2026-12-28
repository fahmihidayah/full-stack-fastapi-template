<script lang="ts">
  import PostComposer from "#lib/features/posts/components/PostComposer.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { ActionData, PageData } from "./$types"

  let { data, form }: { data: PageData; form: ActionData } = $props()
</script>

<svelte:head>
  <title>{m.posts_new_page_title()}</title>
</svelte:head>

<PostComposer
  mode="create"
  categories={data.categories}
  errorMessage={form?.error ?? null}
/>
