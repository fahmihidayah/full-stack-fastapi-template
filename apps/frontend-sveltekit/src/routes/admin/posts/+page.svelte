<script lang="ts">
  import { PenSquare, Search } from "@lucide/svelte"
  import Badge from "#lib/components/ui/Badge.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { PageData } from "./$types"

  let { data }: { data: PageData } = $props()

  const totalPages = $derived(Math.max(1, Math.ceil(data.total / data.limit)))

  function buildUrl(overrides: Record<string, string | number | undefined>) {
    const params = new URLSearchParams()
    const merged: Record<string, string | number | undefined> = {
      tab: data.tab,
      category: data.categoryId || undefined,
      q: data.q || undefined,
      page: data.page > 1 ? data.page : undefined,
      ...overrides,
    }
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== "") {
        params.set(k, String(v))
      }
    }
    const qs = params.toString()
    return qs ? `/admin/posts?${qs}` : "/admin/posts"
  }
</script>

<svelte:head>
  <title>{m.posts_page_title()}</title>
</svelte:head>

<div class="space-y-6">
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div>
      <h1 class="text-2xl font-bold tracking-tight">{m.posts_heading()}</h1>
      <p class="text-muted-foreground">{m.posts_subheading()}</p>
    </div>
    <a
      href="/admin/posts/new"
      class="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
    >
      <PenSquare class="size-4" />
      <span>{m.posts_write()}</span>
    </a>
  </div>

  <!-- Tabs & Search -->
  <div class="flex flex-wrap items-center justify-between gap-4 border-b pb-3">
    <div class="flex gap-2">
      <a
        href={buildUrl({ tab: "published", page: undefined })}
        class="rounded-md px-3 py-1.5 text-sm font-medium {data.tab === 'published' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}"
      >
        {m.posts_tab_published()}
      </a>
      <a
        href={buildUrl({ tab: "drafts", page: undefined })}
        class="rounded-md px-3 py-1.5 text-sm font-medium {data.tab === 'drafts' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}"
      >
        {m.posts_tab_drafts()}
      </a>
    </div>

    <form method="GET" action="/admin/posts" class="flex items-center gap-2">
      <input type="hidden" name="tab" value={data.tab} />
      {#if data.categoryId}
        <input type="hidden" name="category" value={data.categoryId} />
      {/if}
      <div class="relative">
        <Search class="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
        <input
          type="search"
          name="q"
          value={data.q}
          placeholder={m.posts_search_placeholder()}
          class="h-9 rounded-md border border-input bg-transparent pl-8 pr-3 text-sm outline-none focus-visible:border-ring"
        />
      </div>
    </form>
  </div>

  <!-- Category pills -->
  {#if data.categories.length > 0}
    <div class="flex flex-wrap gap-2">
      <a
        href={buildUrl({ category: undefined, page: undefined })}
        class="rounded-full border px-3 py-1 text-xs font-medium {data.categoryId === '' ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent'}"
      >
        {m.posts_all_categories()}
      </a>
      {#each data.categories as cat (cat.id)}
        <a
          href={buildUrl({ category: cat.id, page: undefined })}
          class="rounded-full border px-3 py-1 text-xs font-medium {data.categoryId === cat.id ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent'}"
        >
          {cat.name}
        </a>
      {/each}
    </div>
  {/if}

  <!-- Post list -->
  {#if data.posts.length === 0}
    <div class="rounded-lg border border-dashed p-12 text-center">
      <h2 class="text-lg font-semibold">
        {data.tab === "drafts" ? m.posts_empty_drafts_title() : m.posts_empty_title()}
      </h2>
      <p class="mt-1 text-sm text-muted-foreground">{m.posts_empty_description()}</p>
      <a
        href="/admin/posts/new"
        class="mt-4 inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <PenSquare class="size-4" />
        <span>{m.posts_write()}</span>
      </a>
    </div>
  {:else}
    <div class="divide-y rounded-lg border bg-card">
      {#each data.posts as post (post.id)}
        <article class="p-5 transition-colors hover:bg-muted/20">
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{m.posts_by({ name: post.author.name })}</span>
            <span>•</span>
            <span>{m.posts_reading_time({ minutes: String(post.reading_time) })}</span>
            {#if post.category}
              <Badge variant="secondary">{post.category.name}</Badge>
            {/if}
            {#if post.status === "draft"}
              <Badge variant="outline">{m.posts_status_draft()}</Badge>
            {/if}
          </div>
          <a href="/admin/posts/{post.id}" class="mt-2 block group">
            <h2 class="text-xl font-semibold group-hover:text-primary">{post.title}</h2>
            {#if post.excerpt}
              <p class="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{post.excerpt}</p>
            {/if}
          </a>
        </article>
      {/each}
    </div>

    {#if totalPages > 1}
      <div class="flex items-center justify-between text-sm text-muted-foreground">
        <span>{m.posts_page_of({ page: String(data.page), total: String(totalPages) })}</span>
        <div class="flex gap-2">
          {#if data.page > 1}
            <a href={buildUrl({ page: data.page - 1 })} class="rounded-md border px-3 py-1 hover:bg-accent">
              {m.posts_prev_page()}
            </a>
          {/if}
          {#if data.page < totalPages}
            <a href={buildUrl({ page: data.page + 1 })} class="rounded-md border px-3 py-1 hover:bg-accent">
              {m.posts_next_page()}
            </a>
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</div>
