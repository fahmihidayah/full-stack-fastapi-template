import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { FileText, PenLine, Search } from "lucide-react"
import { useEffect, useState } from "react"
import { z } from "zod"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PostCard } from "@/features/posts/components/PostCard"
import {
  categoriesQueryOptions,
  POSTS_PAGE_SIZE,
  postsQueryOptions,
} from "@/features/posts/queries"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

const postsSearchSchema = z.object({
  category: z.string().optional().catch(undefined),
  tab: z.enum(["published", "drafts"]).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
})

export const Route = createFileRoute("/admin/posts/")({
  validateSearch: postsSearchSchema,
  loaderDeps: ({ search }) => ({
    category: search.category,
    tab: search.tab,
    q: search.q,
    page: search.page,
  }),
  loader: async ({ context, deps }) => {
    const isDrafts = deps.tab === "drafts"
    await Promise.all([
      context.queryClient.ensureQueryData(categoriesQueryOptions()),
      context.queryClient.ensureQueryData(
        postsQueryOptions({
          categoryId: deps.category,
          status: isDrafts ? "draft" : "published",
          authorId: isDrafts ? context.user.id : undefined,
          q: deps.q,
          page: deps.page ?? 1,
        }),
      ),
    ])
  },
  component: PostsFeedPage,
  head: () => ({
    meta: [
      {
        title: m.posts_page_title(),
      },
    ],
  }),
})

function PostsFeedPage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { user } = useAuth()

  const activeTab = search.tab ?? "published"
  const isDrafts = activeTab === "drafts"
  const currentPage = search.page ?? 1

  const [searchInput, setSearchInput] = useState(search.q ?? "")

  useEffect(() => {
    setSearchInput(search.q ?? "")
  }, [search.q])

  useEffect(() => {
    const trimmed = searchInput.trim()
    const currentQ = search.q ?? ""
    if (trimmed === currentQ) {
      return
    }
    const timer = setTimeout(() => {
      navigate({
        search: (prev) => ({
          ...prev,
          q: trimmed || undefined,
          page: undefined,
        }),
        replace: true,
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [navigate, search.q, searchInput])

  const { data: categories } = useQuery(categoriesQueryOptions())

  const { data: postsData, isLoading } = useQuery({
    ...postsQueryOptions({
      categoryId: search.category,
      status: isDrafts ? "draft" : "published",
      authorId: isDrafts ? user?.id : undefined,
      q: search.q,
      page: currentPage,
    }),
    enabled: !isDrafts || !!user,
    placeholderData: keepPreviousData,
  })

  const totalCount = postsData?.count ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / POSTS_PAGE_SIZE))

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {m.posts_heading()}
          </h1>
          <p className="text-muted-foreground">{m.posts_subheading()}</p>
        </div>
        <Button asChild>
          <Link to="/admin/posts/new">
            <PenLine className="mr-2 h-4 w-4" />
            {m.posts_write()}
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            navigate({
              search: (prev) => ({
                ...prev,
                tab: value === "drafts" ? "drafts" : undefined,
                page: undefined,
              }),
            })
          }}
        >
          <TabsList>
            <TabsTrigger value="published">
              {m.posts_tab_published()}
            </TabsTrigger>
            <TabsTrigger value="drafts">{m.posts_tab_drafts()}</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={m.posts_search_placeholder()}
            aria-label={m.posts_search_placeholder()}
            className="pl-9"
          />
        </div>
      </div>

      {categories && categories.data.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  category: undefined,
                  page: undefined,
                }),
              })
            }
          >
            <Badge variant={!search.category ? "default" : "outline"}>
              {m.posts_all_categories()}
            </Badge>
          </button>
          {categories.data.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() =>
                navigate({
                  search: (prev) => ({
                    ...prev,
                    category: cat.id,
                    page: undefined,
                  }),
                })
              }
            >
              <Badge
                variant={search.category === cat.id ? "default" : "outline"}
              >
                {cat.name}
              </Badge>
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-6 pt-2">
          {["sk-1", "sk-2", "sk-3"].map((key) => (
            <div key={key} className="space-y-3 border-b pb-6">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
      ) : !postsData || postsData.data.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="mb-4 rounded-full bg-muted p-4">
            <FileText className="h-8 w-8 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-semibold">
            {isDrafts ? m.posts_empty_drafts_title() : m.posts_empty_title()}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {m.posts_empty_description()}
          </p>
        </div>
      ) : (
        <div>
          {postsData.data.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t pt-4">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  page: Math.max(1, currentPage - 1),
                }),
              })
            }
          >
            {m.posts_prev_page()}
          </Button>
          <span className="text-sm text-muted-foreground">
            {m.posts_page_of({
              page: String(currentPage),
              total: String(totalPages),
            })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  page: Math.min(totalPages, currentPage + 1),
                }),
              })
            }
          >
            {m.posts_next_page()}
          </Button>
        </div>
      )}
    </div>
  )
}
