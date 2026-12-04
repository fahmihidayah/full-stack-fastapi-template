# Post Feature — AI-Readable Technical Specification & Implementation Blueprint

> **Purpose:** Machine-actionable specification of the full-stack **Post** feature (rich-text blogging/articles with drafts, categories, search, pagination, and embedded media) designed for projects built on the `full-stack-fastapi-template` stack (**FastAPI + SQLModel + Alembic** backend, **React 19 + TanStack Router + TanStack Query + Tailwind + shadcn/ui + Lexical + Paraglide i18n** frontend).
>
> **How an AI agent should use this document:** Read Sections 1–2 for stack prerequisites and file layout, implement Backend (Sections 3–7) first, run migrations and regenerate the OpenAPI client (`bun run generate-client`), then implement Frontend (Sections 8–12) and verify against Section 13.

---

## 1. Feature Summary & Capabilities

- **Rich-text posts** stored as serialized **Lexical JSON** (`editorState.toJSON()`), rendered with identical Medium-like typography in both editor and read-only viewer.
- **Publication workflow:** `draft` ↔ `published` status lifecycle with automatic `published_at` timestamp management.
- **Derived metadata:** Backend computes `excerpt` (word-boundary truncated plain text, max 200 chars + ellipsis) and `reading_time` (minutes at 200 WPM, min 1) on create and content update.
- **Visibility & Authorization:**
  - All endpoints require authentication (`CurrentUser`).
  - Published posts are readable by all authenticated users.
  - Drafts are private to their author (and superusers); other users receive `404` (existence hidden).
  - Mutating (update/delete) requires author ownership or superuser; non-owners get `403` on published posts and `404` on drafts.
- **Organization & Discovery:** Optional `category_id` FK (`ON DELETE RESTRICT`), case-insensitive title search (`q` with LIKE wildcard escaping), status/category/author filters, deterministic ordering, and offset pagination (`skip`/`limit`).
- **Media integration:** Inline image upload in the Lexical editor via `POST /api/v1/media/` storing relative URLs (`/api/v1/media/<id>/file`) inside custom `ImageNode` nodes.

---

## 2. Prerequisites & Cross-Module Contracts

Before implementing `post`, the target project must provide:

### Backend Dependencies
| Module | Required Symbols / Contracts |
|---|---|
| `app.core.deps` | `SessionDep` (`Annotated[Session, Depends(get_db)]`), `CurrentUser` (authenticated active `User`) |
| `app.core.schemas` | `get_datetime_utc() -> datetime`, `Message(message: str)` |
| `app.user.model` | `User` table with `id: UUID`, `email: str`, `full_name: str \| None`, `is_superuser: bool`, and relationship `posts: list["Post"] = Relationship(back_populates="author", cascade_delete=True)` |
| `app.category` | `Category` table (`id: UUID`, `name: str`, `slug: str`, `posts: list["Post"] = Relationship(back_populates="category")`), `CategoryRepository.get_by_id(id) -> Category \| None`, and delete guard refusing category deletion (`409 Conflict`) when `count_posts(category_id) > 0` |
| `app.media` | Upload endpoint returning `{ url: str, width: int \| None, height: int \| None }` (exposed as `MediaService.uploadMedia({ body: { file, alt_text } })` in generated frontend client) |
| `app.main` | `api_router.include_router(posts_router)` mounted under `settings.API_V1_STR` (`/api/v1`), with `custom_generate_unique_id` producing `<tag>-<endpoint_name>` |
| `app.alembic.env` | Import `from app.post.model import Post` so Alembic autogenerate detects the table |

### Frontend Dependencies
- **Router:** TanStack Router file-based routes under `src/routes/_layout/` (authenticated shell).
- **Data fetching:** TanStack Query (`@tanstack/react-query`) + generated OpenAPI client (`@/client` exporting `PostsService`, `CategoriesService`, `MediaService`, `PostPublic`, `PostSummary`, `PostStatus`).
- **Hooks & Utils:** `useAuth()` (returns `{ user }`), `useCustomToast()` (`showSuccessToast`, `showErrorToast`), `handleError`, `getInitials`, `cn`.
- **UI Primitives (shadcn/ui):** `Avatar`, `Badge`, `Button`, `Dialog`, `Input`, `Label`, `LoadingButton`, `Select`, `Skeleton`, `Tabs`.
- **i18n:** Paraglide JS (`@/paraglide/messages` as `m`, `@/paraglide/runtime` `getLocale()`).
- **Lexical packages** (pin all to matching version, e.g. `0.53.0`):
  `lexical`, `@lexical/code`, `@lexical/history`, `@lexical/link`, `@lexical/markdown`, `@lexical/react`, `@lexical/rich-text`, `@lexical/selection`, `@lexical/utils`.

---

## 3. Repository File Map

```text
apps/backend/
├── app/
│   ├── main.py                                  # Register posts_router
│   ├── alembic/
│   │   ├── env.py                               # Import Post model
│   │   └── versions/<rev>_add_category_and_post_tables.py
│   └── post/                                    # Modular monolith package
│       ├── __init__.py
│       ├── model.py                             # PostStatus, PostBase, PostCreate, PostUpdate, Post, PostAuthor, PostCategory, PostSummary, PostPublic, PostsPublic
│       ├── content.py                           # Pure Lexical JSON validation, text extraction, excerpt, reading time
│       ├── repository.py                        # SQLModel queries only (no HTTPException/auth)
│       ├── service.py                           # Business rules, visibility/ownership auth, derived fields, status transitions
│       └── controller.py                        # Thin FastAPI APIRouter (/posts)
└── tests/
    ├── post/test_content.py                     # Unit tests for content.py
    ├── utils/post.py                            # Lexical JSON builders + DB fixture helpers
    └── api/routes/test_posts.py                 # Full API integration test suite

apps/frontend/
├── messages/{en,id}.json                        # posts_*, editor_*, nav_posts i18n keys
├── src/
│   ├── index.css                                # .post-content & .pc-* typography rules
│   ├── components/
│   │   ├── Sidebar/AppSidebar.tsx               # Nav item: { icon: Newspaper, title: m.nav_posts(), path: "/posts" }
│   │   └── Posts/
│   │       ├── queries.ts                       # postKeys, categoryKeys, queryOptions factories
│   │       ├── PostCard.tsx                     # Feed card (uses PostSummary)
│   │       ├── PostComposer.tsx                 # Create/Edit form + status actions + unsaved guard
│   │       ├── DeletePost.tsx                   # Confirmation dialog + delete mutation
│   │       ├── PostMeta.tsx                     # formatPostDate, DraftBadge, PostByline
│   │       ├── PostStates.tsx                   # PostSkeleton, PostNotFound
│   │       └── editor/
│   │           ├── commands.ts                  # INSERT_IMAGE_COMMAND, OPEN_LINK_DIALOG_COMMAND, BLOCK_TYPES
│   │           ├── theme.ts                     # editorTheme mapping Lexical nodes -> .pc-* classes
│   │           ├── urls.ts                      # isSafeUrl, normalizeLinkUrl, resolveMediaUrl
│   │           ├── useSelectionState.ts         # Active selection formatting hook + setBlockType
│   │           ├── ImageNode.tsx                # Custom DecoratorNode ("image") with select/delete & DOM import/export
│   │           ├── ImagesPlugin.tsx             # Handles INSERT_IMAGE_COMMAND
│   │           ├── LinkDialogPlugin.tsx         # Link modal + Cmd/Ctrl+K shortcut + selection restore
│   │           ├── ToolbarPlugin.tsx            # Sticky top formatting toolbar + Media upload
│   │           ├── FloatingToolbarPlugin.tsx    # Selection-anchored portal bubble toolbar
│   │           ├── PostEditor.tsx               # Editable LexicalComposer wrapper
│   │           └── PostViewer.tsx               # Read-only LexicalComposer wrapper
│   └── routes/_layout/posts/
│       ├── index.tsx                            # /posts (feed: tabs, search, category chips, pagination)
│       ├── new.tsx                              # /posts/new (renders <PostComposer />)
│       └── $postId/
│           ├── index.tsx                        # /posts/:postId (article view + edit/delete controls)
│           └── edit.tsx                         # /posts/:postId/edit (auth redirect + <PostComposer post={post} />)
└── tests/
    ├── utils/posts.ts                           # Playwright API & UI helpers
    └── posts.spec.ts                            # E2E tests
```

---

## 4. Backend Database Schema & Migration

### Table: `post`

| Column | SQL Type | Nullable | Default / Constraints | Index |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `uuid.uuid4` | PK |
| `title` | `VARCHAR(255)` | No | `min_length=1, max_length=255` | — |
| `content` | `TEXT` | No | Serialized Lexical JSON (max 1,000,000 chars) | — |
| `excerpt` | `VARCHAR(300)` | Yes | Derived plain text (max ~201 chars) | — |
| `reading_time` | `INTEGER` | No | `1`, `>= 1` | — |
| `status` | `VARCHAR(20)` | No | `"draft"` (`PostStatus.DRAFT` or `PostStatus.PUBLISHED`) | — |
| `category_id` | `UUID` | Yes | FK → `category.id` (`ON DELETE RESTRICT`) | `ix_post_category_id` |
| `author_id` | `UUID` | No | FK → `user.id` (`ON DELETE CASCADE`) | `ix_post_author_id` |
| `created_at` | `UTCDateTime` | Yes | `get_datetime_utc()` | — |
| `updated_at` | `UTCDateTime` | Yes | `get_datetime_utc()` | — |
| `published_at` | `UTCDateTime` | Yes | `None` (set on publish, cleared on unpublish) | — |

### Foreign Key Semantics
- **`author_id -> user.id (CASCADE)`**: Deleting a user (self-delete or admin delete) automatically deletes all their posts.
- **`category_id -> category.id (RESTRICT)`**: Deleting a category that still has posts (draft or published) is blocked both by DB constraint and `CategoryService.delete_category` (`409 Conflict`).

---

## 5. Backend Domain Models & Validation (`app/post/model.py` & `content.py`)

### Enum
```python
class PostStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
```

### Request Schemas
1. **`PostCreate(PostBase)`**
   - `title: str` (`min_length=1, max_length=255`) — trimmed via `_strip_title`; whitespace-only raises `ValueError("must not be blank")` → `422`.
   - `content: str` (`min_length=1, max_length=1_000_000`) — validated via `validate_content(value)` → `422` on error.
   - `status: PostStatus = PostStatus.DRAFT`
   - `category_id: uuid.UUID | None = None`
   - Server-owned fields (`author_id`, `excerpt`, `reading_time`, `published_at`, `created_at`, `updated_at`) are NOT accepted; extra fields are ignored.

2. **`PostUpdate(SQLModel)`**
   - All fields optional (`default=None`): `title`, `content`, `status`, `category_id`.
   - Same validators apply when non-`None`.
   - **Important partial-update rule:** `service.update_post` filters `post_in.model_dump(exclude_unset=True)` to drop any key whose value is `None`. Explicit `null` values in JSON are treated as **"leave unchanged"** (note: this means unsetting `category_id` back to `null` via PUT is currently a no-op unless changed to a sentinel/explicit-null check in your target project).

### Response Schemas
- **`PostAuthor`**: `{ id: UUID, name: str }` where `name = user.full_name or user.email.split("@", 1)[0]`.
- **`PostCategory`**: `{ id: UUID, name: str, slug: str }`.
- **`PostSummary`** (used in list responses — **omits `content`** to keep feed payloads small):
  `id`, `title`, `excerpt`, `reading_time`, `status`, `category_id`, `author_id`, `created_at`, `updated_at`, `published_at`, `author: PostAuthor`, `category: PostCategory | None`.
- **`PostPublic(PostSummary)`** (used in single-post GET/POST/PUT): adds `content: str`.
- **`PostsPublic`**: `{ data: list[PostSummary], count: int }`.

### Lexical Content Pipeline (`app/post/content.py`)
Constants:
- `MAX_CONTENT_LENGTH = 1_000_000`
- `EXCERPT_LENGTH = 200`
- `WORDS_PER_MINUTE = 200`
- `_ALLOWED_URL_SCHEMES = {"http", "https", "mailto", "tel"}`
- `_URL_KEYS_BY_NODE_TYPE = {"link": "url", "autolink": "url", "image": "src"}`
- `_INLINE_ELEMENT_TYPES = {"link", "autolink"}`

Rules:
1. **`validate_content(content: str) -> str`**:
   - Rejects `len(content) > MAX_CONTENT_LENGTH`.
   - Parses JSON (`json.loads`); catches `(ValueError, RecursionError)` → raises `ValueError("Content must be valid JSON")`.
     *(Compatibility note: the reference repo uses Python 3.14 PEP 758 `except ValueError, RecursionError:`; use parenthesized `except (ValueError, RecursionError):` for Python < 3.14.)*
   - Requires top-level `dict` with `data["root"]` being a `dict` where `root["type"] == "root"` and `isinstance(root["children"], list)`.
   - Traverses tree **iteratively** (explicit stack, reversed children push for document order) so deeply nested trees (e.g. 500+ levels) never hit Python recursion limits.
   - Ensures every `children` attribute (if present) is a `list` of `dict`s.
   - For any node of type `link`/`autolink` (`url`) or `image` (`src`), requires `_is_safe_url(value)`: non-empty string whose `urlsplit(url.strip()).scheme.lower()` is `""` (relative URL like `/api/v1/media/<id>/file` or `#anchor`) or in `_ALLOWED_URL_SCHEMES`. Blocks `javascript:`, `data:`, `vbscript:`, etc.
   - Returns original `content` string unchanged.
2. **`extract_text(content: str) -> str`**:
   - Iterates nodes in document order: appends `node["text"]` for text nodes, `" "` for `type == "linebreak"`, and `" "` for block elements (nodes with list `children` whose `type` is NOT in `_INLINE_ELEMENT_TYPES`, so inline links don't break surrounding punctuation/words).
   - Collapses whitespace (`\s+` → `" "`) and strips.
3. **`build_excerpt(text: str, length: int = 200) -> str | None`**:
   - Returns `None` if `text` is empty.
   - Returns `text` as-is if `len(text) <= length`.
   - Otherwise slices `text[:length]`, backtracks to last space (`rsplit(" ", 1)[0]`) if a space exists, strips trailing `" ,.;:"`, and appends `"…"`.
4. **`reading_time_minutes(text: str) -> int`**:
   - `max(1, math.ceil(len(text.split()) / 200))`.

---

## 6. Backend Layer Responsibilities & Business Rules

Follow strict 3-layer separation inside `app/post/`:

### Repository (`repository.py`) — Data Access Only
- **No `HTTPException`, no authorization logic.**
- `get_by_id(post_id) -> Post | None`
- `list_posts(*, visible_to, category_id, status, author_id, search, skip, limit) -> tuple[list[Post], int]`:
  - Visibility filter: if `visible_to is not None`, adds `or_(Post.status == PostStatus.PUBLISHED, Post.author_id == visible_to)`. Superusers pass `visible_to=None`.
  - Search filter: `col(Post.title).icontains(search, autoescape=True)` (case-insensitive substring, `%` and `_` matched literally).
  - Eager loads `Post.author` and `Post.category` via `selectinload(...)` to prevent N+1 queries.
  - Ordering: `func.coalesce(Post.published_at, Post.created_at).desc(), col(Post.id)` (deterministic tie-breaker).
  - Returns `(rows, total_count)`.
- `save(post) -> Post` (`add`, `commit`, `refresh`)
- `delete(post) -> None` (`delete`, `commit`)

### Service (`service.py`) — All Business Logic & Auth
- **Authorization helpers:**
  - `_can_manage(post, user) -> bool`: `user.is_superuser or post.author_id == user.id`
  - `_get_visible_post(post_id, current_user) -> Post`: raises `404 ("Post not found")` if post doesn't exist OR (`post.status != PUBLISHED` and not `_can_manage`).
  - `_get_manageable_post(post_id, current_user) -> Post`: calls `_get_visible_post` first (so others' drafts return `404`), then raises `403 ("Not enough permissions")` if not `_can_manage` (so others' published posts return `403`).
- **Category validation:** `_ensure_category_exists(category_id)` raises `400 ("Category not found")` if `category_repo.get_by_id(category_id)` is `None`.
- **Status / `published_at` state machine (`_apply_status`):**
  - `draft` → `draft`: `published_at` remains `None`.
  - `draft` → `published`: sets `published_at = get_datetime_utc()` (only if currently `None`).
  - `published` → `published` (edit): **preserves** original `published_at`.
  - `published` → `draft` (unpublish): resets `published_at = None`.
- **Derived fields (`_apply_derived_fields`):**
  - Run on `create_post`, and on `update_post` only when `"content"` is in the updated fields.
  - `update_post` always updates `post.updated_at = get_datetime_utc()`.

### Authorization & Visibility Matrix

| Action | Unauthenticated | Regular User (own draft) | Regular User (own published) | Regular User (other's draft) | Regular User (other's published) | Superuser (any post) |
|---|---|---|---|---|---|---|
| `GET /posts/` | `401` | Included | Included | **Excluded** (even with `author_id`+`status=draft`) | Included | All included |
| `GET /posts/{id}` | `401` | `200` | `200` | **`404`** | `200` | `200` |
| `POST /posts/` | `401` | `200` | `200` | N/A | N/A | `200` |
| `PUT /posts/{id}` | `401` | `200` | `200` | **`404`** | **`403`** | `200` (keeps original `author_id`) |
| `DELETE /posts/{id}` | `401` | `200` | `200` | **`404`** | **`403`** | `200` |

---

## 7. Backend HTTP API Specification (`app/post/controller.py`)

Router prefix: `/api/v1/posts`, tag: `["posts"]`. Controller is thin: injects `PostServiceDep` (`Depends(get_post_service)`) and `CurrentUser`, delegates 1-to-1 to `PostService`.

| Method | Path | Query / Body | Response | Error Codes |
|---|---|---|---|---|
| `GET` | `/api/v1/posts/` | `category_id?: UUID`, `status?: PostStatus`, `author_id?: UUID`, `q?: str (max 255)`, `skip: int = 0 (>=0)`, `limit: int = 100 (1..100)` | `200 PostsPublic` (`{data: PostSummary[], count}`) | `401`, `422` |
| `GET` | `/api/v1/posts/{id}` | Path: `id: UUID` | `200 PostPublic` | `401`, `404`, `422` |
| `POST` | `/api/v1/posts/` | Body: `PostCreate` | `200 PostPublic` | `400` (unknown category), `401`, `422` |
| `PUT` | `/api/v1/posts/{id}` | Path: `id: UUID`, Body: `PostUpdate` | `200 PostPublic` | `400` (unknown category), `401`, `403`, `404`, `422` |
| `DELETE` | `/api/v1/posts/{id}` | Path: `id: UUID` | `200 Message("Post deleted successfully")` | `401`, `403`, `404`, `422` |

After implementing backend routes/schemas, run `bun run generate-client` to generate `PostsService` and TypeScript types in `apps/frontend/src/client/`.

---

## 8. Frontend Routing & Data Fetching

### File-Based Routes (`apps/frontend/src/routes/_layout/posts/`)

| Route | File | Behavior |
|---|---|---|
| `/posts` | `index.tsx` | **Feed page.** URL search params validated via Zod (`category?: string`, `tab?: "published" \| "drafts"`, `q?: string`, `page?: number >= 1`, all `.optional().catch(undefined)`). Debounces search input (300ms) into URL `q` with `replace: true` and resets `page`. When `tab === "drafts"`, queries `status: "draft"` + `authorId: user?.id` (`enabled: !isDrafts \|\| !!user`). Uses `placeholderData: keepPreviousData` for smooth pagination. Shows category filter chips, `PostCard` list, empty states, and Prev/Next pagination when `totalPages > 1`. |
| `/posts/new` | `new.tsx` | Renders `<PostComposer />`. |
| `/posts/$postId` | `$postId/index.tsx` | **Article view.** Fetches `postQueryOptions(postId)`. Shows `PostSkeleton` while loading, `PostNotFound` on error. Computes `canManage = !!user && (user.is_superuser \|\| user.id === post.author_id)` to conditionally render Edit link and `<DeletePost />`. Renders `<PostViewer key={post.updated_at ?? post.id} content={post.content} />` (key forces Lexical remount after edits). |
| `/posts/$postId/edit` | `$postId/edit.tsx` | **Edit page.** Fetches `postQueryOptions(postId)`. Waits for `post` and `user`. If `!user.is_superuser && user.id !== post.author_id`, redirects via `<Navigate to="/posts/$postId" params={{ postId }} replace />`. Renders `<PostComposer key={post.id} post={post} />`. |

### TanStack Query Layer (`components/Posts/queries.ts`)

```ts
export const POSTS_PAGE_SIZE = 10

export const postKeys = {
  all: ["posts"] as const,
  list: (filters: PostListFilters) => ["posts", "list", filters] as const,
  detail: (id: string) => ["posts", "detail", id] as const,
}

export const categoryKeys = {
  all: ["categories"] as const,
}
```
- `postsQueryOptions(filters)`: maps `page` (1-indexed) → `skip: (page - 1) * 10, limit: 10`.
- `postQueryOptions(id)`: sets `retry: false` so `404` renders `PostNotFound` immediately.
- `categoriesQueryOptions()`: fetches `limit: 100`.

### Cache Mutation Rules
- **Create / Update (`PostComposer`):**
  - `onSuccess`: `queryClient.setQueryData(postKeys.detail(saved.id), saved)`.
    - If `saved.status === "published"`: toast (`posts_updated_success` or `posts_published_success`) → navigate to `/posts/$postId`.
    - If `saved.status === "draft"`: toast (`posts_draft_saved`) → if newly created (`!post`), navigate to `/posts/$postId/edit` with `replace: true`.
  - `onSettled`: invalidate `postKeys.all` AND `categoryKeys.all` (so category post counts stay fresh).
- **Delete (`DeletePost`):**
  - `onSuccess`: toast (`posts_deleted_success`) → close dialog → `queryClient.removeQueries({ queryKey: postKeys.detail(id) })` → navigate to `/posts`.
  - `onSettled`: invalidate `postKeys.all` AND `categoryKeys.all`.

---

## 9. Frontend Core Components (`components/Posts/`)

1. **`PostComposer.tsx`**:
   - Props: `{ post?: PostPublic }`.
   - Local state: `title`, `categoryId` (uses sentinel `NO_CATEGORY = "__none__"` because Radix `Select` forbids empty-string item values; mapped to `null` in payload), `content` (held in `useRef` initialized to `post?.content ?? EMPTY_DOCUMENT` to avoid re-renders on every keystroke), `isEmpty`, `pendingStatus`, `dirty` ref.
   - **Auto-growing `TitleInput`**: `<textarea rows={1} maxLength={255}>` that strips newlines (`/\n/g` → `" "`), auto-resizes height in `useLayoutEffect`, and moves focus to `[data-testid="post-editor"]` on `Enter`.
   - **Client validation before submit:**
     - `title.trim()` required for both draft & publish (`posts_title_required`).
     - Non-empty content required when `status === "published"` (`posts_content_required`); drafts may have empty body.
   - **Unsaved changes guard:** TanStack Router `useBlocker({ shouldBlockFn: () => dirty.current && !window.confirm(m.posts_unsaved_confirm()), enableBeforeUnload: () => dirty.current })`. Cleared (`dirty.current = false`) inside `onSuccess` before navigating.
   - **Action buttons:**
     - Draft button: `"Save draft"` (if new/draft) or `"Unpublish"` (if published).
     - Publish button: `"Publish"` (if new/draft) or `"Update"` (if published).
   - **No-categories banner:** Shown if `categories?.data.length === 0`; includes link to `/categories` if `user?.is_superuser`.

2. **`PostCard.tsx`**:
   - Renders `PostByline`, link to `/posts/$postId` wrapping `<h2>` title and `line-clamp-2` serif `excerpt`, clickable category `Badge` (links to `/posts?category=<id>`), and `DraftBadge` when `status === "draft"`.
   - `data-testid="post-card"`.

3. **`PostMeta.tsx`**:
   - `formatPostDate(post)`: uses `post.published_at ?? post.created_at` formatted with `toLocaleDateString(getLocale(), { month: "short", day: "numeric", year: "numeric" })`.
   - `DraftBadge`: amber outline `Badge`.
   - `PostByline`: `Avatar` (`getInitials(post.author.name)`) + author name + reading time + `<time>`. Supports `size="sm"` (inline, for cards) and `size="md"` (stacked, for article header).

4. **`DeletePost.tsx`**:
   - Trigger button + confirmation `Dialog` displaying post title + `LoadingButton` destructive confirm.

5. **`PostStates.tsx`**:
   - `PostSkeleton` (loading placeholder matching article layout) and `PostNotFound` (empty state with link back to `/posts`).

---

## 10. Frontend Lexical Editor & Viewer (`components/Posts/editor/`)

### Registered Nodes (`EDITOR_NODES` — shared by `PostEditor` and `PostViewer`)
`[HeadingNode, QuoteNode, CodeNode, LinkNode, AutoLinkNode, ImageNode]`

### `PostEditor.tsx`
- Wraps `LexicalComposer` (`namespace: "post-editor"`, `theme: editorTheme`, `nodes: EDITOR_NODES`, `editorState: initialContent ?? undefined`).
- Plugins mounted:
  1. `ToolbarPlugin` (inside sticky header `top-16 z-10`)
  2. `RichTextPlugin` (`ContentEditable` with `data-testid="post-editor"` and class `post-content`)
  3. `HistoryPlugin` (Undo/Redo)
  4. `LinkPlugin` (`validateUrl={isSafeUrl}`)
  5. `ClickableLinkPlugin` (`newTab`)
  6. `MarkdownShortcutPlugin` (`transformers = [HEADING, CODE, INLINE_CODE, BOLD_ITALIC_STAR, BOLD_STAR, ITALIC_STAR, LINK]`)
  7. `OnChangePlugin` (`ignoreSelectionChange`; emits `{ content: JSON.stringify(editorState.toJSON()), isEmpty: !editorState.read($hasContent) }`)
     - `$hasContent()` returns `true` if root text content is non-blank OR `$dfs()` finds any `ImageNode`.
  8. `ImagesPlugin`
  9. `LinkDialogPlugin`
  10. `FloatingToolbarPlugin`

### `PostViewer.tsx`
- Read-only `LexicalComposer` (`namespace: "post-viewer"`, `editable: false`, `theme: editorTheme`, `nodes: EDITOR_NODES`, `editorState: content`) with `RichTextPlugin` + `ContentEditable` (`data-testid="post-content"`, `className="post-content outline-none"`).

### Custom Nodes & Plugins Details
- **`ImageNode.tsx` (`DecoratorNode<JSX.Element>`)**:
  - Serialized shape: `{ type: "image", version: 1, src, altText, width, height }`.
  - Block node (`isInline(): false`), wrapped in `<div class="pc-image">`.
  - `ImageComponent`: resolves `src` via `resolveMediaUrl(src)`, supports click-to-select (when editable) and `Backspace`/`Delete` removal via `useLexicalNodeSelection`.
  - `importDOM`: converts pasted `<img>` elements but strips `data:` URIs and unsafe URLs (matching backend validation).
- **`ImagesPlugin.tsx`**: Registers `INSERT_IMAGE_COMMAND` → `$insertNodeToNearestRoot($createImageNode(payload))`.
- **`ToolbarPlugin.tsx`**:
  - Controls: Undo, Redo, Block style `Select` (`paragraph`, `h1`..`h6`, `code`), Bold, Italic, Underline, Inline code, Link, Alignment (`left`, `center`, `right`, `justify`), Image upload.
  - Buttons use `onMouseDown={(e) => e.preventDefault()}` to preserve editor text selection.
  - `SelectContent` uses `onCloseAutoFocus={(e) => { e.preventDefault(); editor.focus() }}` to return focus to the document.
  - Image upload: hidden `<input type="file" accept="image/*" data-testid="editor-image-input">`, validates `file.type.startsWith("image/")`, calls `MediaService.uploadMedia({ body: { file, alt_text: filenameWithoutExt.slice(0, 255) } })`, then dispatches `INSERT_IMAGE_COMMAND` with `{ src: data.url, altText, width: data.width, height: data.height }`.
- **`FloatingToolbarPlugin.tsx`**:
  - Rendered via `createPortal(..., document.body)` with `data-testid="floating-toolbar"`.
  - Appears above (or below if near top) non-collapsed, non-whitespace range selections outside code blocks.
  - Actions: Bold, Italic, Underline, Inline code, Link, toggle H2, toggle H3.
  - Repositions on editor updates, `SELECTION_CHANGE_COMMAND`, window `resize`, and capture-phase `scroll`.
- **`LinkDialogPlugin.tsx`**:
  - Triggered by `OPEN_LINK_DIALOG_COMMAND` or `Cmd/Ctrl+K`.
  - Clones current `RangeSelection` into `savedSelection` ref before opening dialog (because dialog steals focus), restores it on apply, and calls `$toggleLink(url, { target: "_blank", rel: "noopener noreferrer" })`.
  - Normalizes URL via `normalizeLinkUrl` (`example.com` → `https://example.com`, `a@b.co` → `mailto:a@b.co`, rejects unsafe schemes with inline error).
  - Shows "Remove link" button when selection is already inside a `LinkNode`.
- **`urls.ts`**:
  - `isSafeUrl`: mirrors backend allow-list (`http:`, `https:`, `mailto:`, `tel:`, or relative).
  - `normalizeLinkUrl`: adds `https://` or `mailto:` when scheme is omitted.
  - `resolveMediaUrl`: prefixes `import.meta.env.VITE_API_URL ?? ""` to single-slash relative URLs (`/api/v1/...`) for dev-mode cross-origin requests.
- **`useSelectionState.ts`**:
  - Tracks `{ blockType, align, isBold, isItalic, isUnderline, isCode, isLink }` on editor updates.
  - Exports `setBlockType(editor, type)` using `$setBlocksType`.

---

## 11. Typography CSS Contract (`apps/frontend/src/index.css`)

`editorTheme` maps Lexical nodes to `.pc-*` classes styled under `.post-content`:

| Lexical Theme Key | Class | Styling Summary |
|---|---|---|
| Container | `.post-content` | Serif (`Charter, Georgia, serif`), `1.25rem`, `line-height: 1.8`, `overflow-wrap: break-word` |
| `paragraph` | `.pc-p` | `margin: 0 0 1.25rem` |
| `heading.h1`..`h6` | `.pc-h1`..`.pc-h6` | Sans-serif bold, `2.25rem` down to `1rem` (h6 uppercase muted) |
| `text.bold/italic/underline/strikethrough/underlineStrikethrough` | `.pc-bold`, `.pc-italic`, `.pc-underline`, `.pc-strike`, `.pc-underline-strike` | Standard inline decorations |
| `text.code` | `.pc-inline-code` | Monospace `0.85em`, `background: var(--muted)`, `padding: 0.15em 0.35em` |
| `link` | `.pc-link` | Underlined with `var(--primary)`, `cursor: pointer` |
| `code` | `.pc-code-block` | Block monospace `0.9rem`, `background: var(--muted)`, `padding: 1rem 1.25rem`, `overflow-x: auto`, `white-space: pre` |
| `image` | `.pc-image` | `margin: 2rem 0` |

---

## 12. i18n Message Keys (`apps/frontend/messages/en.json`)

Add these keys to every locale file (`en.json`, `id.json`, etc.) and compile with Paraglide:

- **Navigation:** `nav_posts`
- **Page titles & Feed:** `posts_page_title`, `posts_new_page_title`, `posts_edit_page_title`, `posts_heading`, `posts_subheading`, `posts_write`, `posts_tab_published`, `posts_tab_drafts`, `posts_search_placeholder`, `posts_all_categories`, `posts_empty_title`, `posts_empty_drafts_title`, `posts_empty_description`, `posts_prev_page`, `posts_next_page`, `posts_page_of` (`{page}`, `{total}`)
- **Meta & Status:** `posts_reading_time` (`{minutes}`), `posts_status_draft`, `posts_status_published`, `posts_new_draft`, `posts_by` (`{name}`)
- **Composer & Actions:** `posts_title_label`, `posts_title_placeholder`, `posts_body_placeholder`, `posts_category_label`, `posts_category_placeholder`, `posts_no_category`, `posts_no_categories`, `posts_save_draft`, `posts_unpublish`, `posts_publish`, `posts_update`, `posts_title_required`, `posts_content_required`, `posts_draft_saved`, `posts_published_success`, `posts_updated_success`, `posts_deleted_success`, `posts_delete_title`, `posts_delete_description` (`{title}`), `posts_unsaved_confirm`, `posts_not_found_title`, `posts_not_found_description`, `posts_back_to_posts`
- **Editor:** `editor_toolbar`, `editor_selection_toolbar`, `editor_undo`, `editor_redo`, `editor_block_type`, `editor_block_paragraph`, `editor_block_heading` (`{level}`), `editor_block_code`, `editor_bold`, `editor_italic`, `editor_underline`, `editor_inline_code`, `editor_link`, `editor_align_left`, `editor_align_center`, `editor_align_right`, `editor_align_justify`, `editor_image`, `editor_image_invalid`, `editor_link_title`, `editor_link_description`, `editor_link_url`, `editor_link_apply`, `editor_link_remove`, `editor_link_invalid`

---

## 13. Testing Matrix & Porting Checklist

### Backend Tests
1. **Unit (`tests/post/test_content.py`):**
   - `extract_text`: headings, paragraphs, `linebreak`, inline `link` (no extra spaces), `image`, whitespace normalization, empty doc.
   - `build_excerpt`: empty → `None`, short unchanged, word-boundary truncation + trailing punctuation strip + `…`, single long word hard-cut.
   - `reading_time_minutes`: 0/1/200 → 1, 201 → 2, 1000 → 5.
   - `validate_content`: 500-level deep tree handled iteratively, `RecursionError` caught, oversized (>1M) rejected.
2. **API Integration (`tests/api/routes/test_posts.py`):**
   - Auth: all 5 endpoints return `401` without token.
   - Create: defaults to `draft` (`published_at=None`), strips title, computes `excerpt` + `reading_time`, falls back author name to email local-part, ignores forged server fields, allows `category_id=None`, rejects unknown category (`400`), rejects invalid/unsafe Lexical payloads (`422`: `javascript:`, `data:`, `vbscript:`, malformed tree, blank title, >255 title).
   - Read & List: visibility matrix (author sees own drafts, other user gets `404` on other's draft and never leaks in list filters, superuser sees all), list omits `content`, LIKE wildcards `%`/`_` escaped in `q`, deterministic ordering & pagination (`skip`/`limit` bounds).
   - Update: partial update, explicit `null` ignored, publish/edit/unpublish `published_at` lifecycle, ownership (`403` published / `404` draft / `200` superuser preserving `author_id`).
   - Delete: ownership matrix + cascade delete when author is deleted.

### Frontend E2E Tests (`apps/frontend/tests/posts.spec.ts`)
- Feed heading, tabs, Write link, category chips.
- Full formatting round-trip: H1–H6, bold/italic/underline/inline code, link dialog (rejects `javascript:`, normalizes `example.com/docs`), center/right alignment, code block, PNG image upload → publish → verify rendered read view + feed listing.
- Floating toolbar on text selection; Markdown shortcut (`### ` → `<h3>`).
- Validation toasts (title required to save; content required to publish).
- Draft → My drafts tab → Edit → Publish lifecycle; Edit published post; Unpublish back to draft; Delete with confirmation dialog.
- Search filtering in feed.
- Multi-user isolation: non-owner cannot see Edit/Delete buttons, `/edit` redirects to `/posts/:id`, other's draft shows "Post not found".

### AI Porting Order (Step-by-Step)
1. Verify prerequisites (`user`, `category`, `media`, `core`) exist and add `User.posts` / `Category.posts` relationships.
2. Create `app/post/{__init__,content,model,repository,service,controller}.py`.
3. Register `posts_router` in `app/main.py` and import `Post` in `app/alembic/env.py`.
4. Generate & run Alembic migration (`uv run alembic revision --autogenerate -m "add post table"` → `upgrade head`).
5. Add backend tests and run `pytest`.
6. Regenerate frontend API client (`bun run generate-client`).
7. Install Lexical packages, add `.post-content`/`.pc-*` CSS to `index.css`, add i18n keys, and add `/posts` to sidebar navigation.
8. Create `components/Posts/queries.ts`, `editor/*`, `Post*.tsx`, `DeletePost.tsx`, and `routes/_layout/posts/**`.
9. Add Playwright tests (`tests/posts.spec.ts`) and run `bun run lint` + `bun run test`.
