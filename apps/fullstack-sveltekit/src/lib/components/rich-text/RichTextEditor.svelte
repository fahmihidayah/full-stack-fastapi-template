<script lang="ts">
  import { TOGGLE_LINK_COMMAND } from "@lexical/link"
  import {
    AlignCenter,
    AlignJustify,
    AlignLeft,
    AlignRight,
    Bold,
    Code,
    Heading2,
    Heading3,
    Image as ImageIcon,
    Italic,
    Link2,
    Loader2,
    Redo2,
    Underline,
    Undo2,
  } from "@lucide/svelte"
  import {
    FORMAT_ELEMENT_COMMAND,
    FORMAT_TEXT_COMMAND,
    type LexicalEditor,
    REDO_COMMAND,
    UNDO_COMMAND,
  } from "lexical"
  import { toast } from "svelte-sonner"
  import Button from "#lib/components/ui/Button.svelte"
  import Dialog from "#lib/components/ui/Dialog.svelte"
  import Input from "#lib/components/ui/Input.svelte"
  import { m } from "#lib/paraglide/messages"
  import { cn } from "#lib/utils"
  import {
    type BlockType,
    INSERT_IMAGE_COMMAND,
    type InsertImagePayload,
    OPEN_LINK_DIALOG_COMMAND,
  } from "./commands"
  import { mountRichTextEditor } from "./editor-controller"
  import {
    INITIAL_SELECTION_STATE,
    type SelectionState,
    setBlockType,
  } from "./selection"
  import { normalizeLinkUrl } from "./urls"

  export interface RichTextChange {
    content: string
    isEmpty: boolean
  }

  export type ImageUploadHandler = (
    file: File,
  ) => Promise<InsertImagePayload | null>

  let {
    initialContent = null,
    onChange,
    onImageUpload,
    placeholder = "",
    ariaLabel,
    namespace = "rich-text-editor",
    class: className = "",
    testId = "rich-text-editor",
  }: {
    initialContent?: string | null
    onChange: (change: RichTextChange) => void
    onImageUpload?: ImageUploadHandler
    placeholder?: string
    ariaLabel?: string
    namespace?: string
    class?: string
    testId?: string
  } = $props()

  let rootEl: HTMLDivElement | undefined = $state()
  let fileInputEl: HTMLInputElement | undefined = $state()
  let editorInstance: LexicalEditor | null = $state(null)
  let selection = $state<SelectionState>({ ...INITIAL_SELECTION_STATE })
  let isEmpty = $state(true)
  let uploading = $state(false)
  let floatingPos = $state<{ top: number; left: number } | null>(null)

  let linkDialogOpen = $state(false)
  let linkUrl = $state("")
  let linkError = $state<string | null>(null)
  let linkIsEditing = $state(false)

  $effect(() => {
    if (!rootEl) return

    const mounted = mountRichTextEditor(rootEl, {
      namespace,
      initialContent,
      callbacks: {
        getSelectionState: () => selection,
        onSelectionStateChange: (next) => {
          selection = next
        },
        onContentChange: (content, empty) => {
          onChange({ content, isEmpty: empty })
        },
        onFloatingPositionChange: (pos) => {
          floatingPos = pos
        },
        onOpenLinkDialog: (existingUrl) => {
          linkUrl = existingUrl
          linkIsEditing = Boolean(existingUrl)
          linkError = null
          linkDialogOpen = true
        },
        onEmptyChange: (empty) => {
          isEmpty = empty
        },
      },
    })

    editorInstance = mounted.editor

    return () => {
      mounted.destroy()
      editorInstance = null
    }
  })

  async function handleImageSelect(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file || !onImageUpload || !editorInstance) return

    if (!file.type.startsWith("image/")) {
      toast.error(m.editor_image_invalid())
      return
    }

    uploading = true
    try {
      const payload = await onImageUpload(file)
      if (payload?.src) {
        editorInstance.dispatchCommand(INSERT_IMAGE_COMMAND, payload)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed")
    } finally {
      uploading = false
    }
  }

  function handleApplyLink(event: SubmitEvent) {
    event.preventDefault()
    if (!editorInstance) return
    const normalized = normalizeLinkUrl(linkUrl)
    if (!normalized) {
      linkError = m.editor_link_invalid()
      return
    }
    editorInstance.dispatchCommand(TOGGLE_LINK_COMMAND, normalized)
    linkDialogOpen = false
    editorInstance.focus()
  }

  function handleRemoveLink() {
    if (!editorInstance) return
    editorInstance.dispatchCommand(TOGGLE_LINK_COMMAND, null)
    linkDialogOpen = false
    editorInstance.focus()
  }
</script>

<!-- Sticky formatting toolbar -->
<div
  role="toolbar"
  aria-label={m.editor_toolbar()}
  class="sticky top-4 z-10 mb-4 flex flex-wrap items-center gap-1 rounded-lg border bg-background/95 p-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80"
>
  <Button
    variant="ghost"
    size="icon"
    class="h-8 w-8"
    aria-label={m.editor_undo()}
    title={m.editor_undo()}
    disabled={!selection.canUndo}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(UNDO_COMMAND, undefined)}
  >
    <Undo2 class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class="h-8 w-8"
    aria-label={m.editor_redo()}
    title={m.editor_redo()}
    disabled={!selection.canRedo}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(REDO_COMMAND, undefined)}
  >
    <Redo2 class="size-4" />
  </Button>

  <div class="mx-1 h-5 w-px bg-border"></div>

  <select
    aria-label={m.editor_block_type()}
    value={selection.blockType}
    onchange={(e) => {
      if (!editorInstance) return
      setBlockType(editorInstance, e.currentTarget.value as BlockType)
      editorInstance.focus()
    }}
    class="h-8 rounded-md border border-input bg-background px-2 text-xs outline-none"
  >
    <option value="paragraph">{m.editor_block_paragraph()}</option>
    <option value="h1">{m.editor_block_heading({ level: "1" })}</option>
    <option value="h2">{m.editor_block_heading({ level: "2" })}</option>
    <option value="h3">{m.editor_block_heading({ level: "3" })}</option>
    <option value="h4">{m.editor_block_heading({ level: "4" })}</option>
    <option value="h5">{m.editor_block_heading({ level: "5" })}</option>
    <option value="h6">{m.editor_block_heading({ level: "6" })}</option>
    <option value="code">{m.editor_block_code()}</option>
  </select>

  <div class="mx-1 h-5 w-px bg-border"></div>

  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.isBold && "bg-accent text-accent-foreground")}
    aria-label={m.editor_bold()}
    aria-pressed={selection.isBold}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
  >
    <Bold class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.isItalic && "bg-accent text-accent-foreground")}
    aria-label={m.editor_italic()}
    aria-pressed={selection.isItalic}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
  >
    <Italic class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.isUnderline && "bg-accent text-accent-foreground")}
    aria-label={m.editor_underline()}
    aria-pressed={selection.isUnderline}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
  >
    <Underline class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.isCode && "bg-accent text-accent-foreground")}
    aria-label={m.editor_inline_code()}
    aria-pressed={selection.isCode}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}
  >
    <Code class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.isLink && "bg-accent text-accent-foreground")}
    aria-label={m.editor_link()}
    aria-pressed={selection.isLink}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(OPEN_LINK_DIALOG_COMMAND, undefined)}
  >
    <Link2 class="size-4" />
  </Button>

  <div class="mx-1 h-5 w-px bg-border"></div>

  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.align === "left" && "bg-accent text-accent-foreground")}
    aria-label={m.editor_align_left()}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_ELEMENT_COMMAND, "left")}
  >
    <AlignLeft class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.align === "center" && "bg-accent text-accent-foreground")}
    aria-label={m.editor_align_center()}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_ELEMENT_COMMAND, "center")}
  >
    <AlignCenter class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.align === "right" && "bg-accent text-accent-foreground")}
    aria-label={m.editor_align_right()}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_ELEMENT_COMMAND, "right")}
  >
    <AlignRight class="size-4" />
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class={cn("h-8 w-8", selection.align === "justify" && "bg-accent text-accent-foreground")}
    aria-label={m.editor_align_justify()}
    onmousedown={(e) => e.preventDefault()}
    onclick={() => editorInstance?.dispatchCommand(FORMAT_ELEMENT_COMMAND, "justify")}
  >
    <AlignJustify class="size-4" />
  </Button>

  {#if onImageUpload}
    <div class="mx-1 h-5 w-px bg-border"></div>
    <Button
      variant="ghost"
      size="icon"
      class="h-8 w-8"
      aria-label={m.editor_image()}
      disabled={uploading}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => fileInputEl?.click()}
    >
      {#if uploading}
        <Loader2 class="size-4 animate-spin" />
      {:else}
        <ImageIcon class="size-4" />
      {/if}
    </Button>
    <input
      bind:this={fileInputEl}
      type="file"
      accept="image/*"
      data-testid="editor-image-input"
      class="hidden"
      onchange={handleImageSelect}
    />
  {/if}
</div>

<!-- Editable surface -->
<div class="relative min-h-[360px]">
  <div
    bind:this={rootEl}
    contenteditable="true"
    role="textbox"
    aria-multiline="true"
    aria-label={ariaLabel ?? placeholder}
    data-testid={testId}
    class={cn("rich-text-content min-h-[360px] outline-none", className)}
  ></div>
  {#if isEmpty && placeholder}
    <div class="rich-text-content pointer-events-none absolute top-0 left-0 select-none text-muted-foreground/60">
      {placeholder}
    </div>
  {/if}
</div>

<!-- Floating selection toolbar -->
{#if floatingPos}
  <div
    role="toolbar"
    tabindex={-1}
    aria-label={m.editor_selection_toolbar()}
    data-testid="floating-toolbar"
    style="position: fixed; top: {floatingPos.top}px; left: {floatingPos.left}px; transform: translateX(-50%);"
    class="z-50 flex items-center gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    onmousedown={(e) => e.preventDefault()}
  >
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.isBold && "bg-accent")}
      aria-label={m.editor_bold()}
      onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
    >
      <Bold class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.isItalic && "bg-accent")}
      aria-label={m.editor_italic()}
      onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
    >
      <Italic class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.isUnderline && "bg-accent")}
      aria-label={m.editor_underline()}
      onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
    >
      <Underline class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.isCode && "bg-accent")}
      aria-label={m.editor_inline_code()}
      onclick={() => editorInstance?.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}
    >
      <Code class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.isLink && "bg-accent")}
      aria-label={m.editor_link()}
      onclick={() => editorInstance?.dispatchCommand(OPEN_LINK_DIALOG_COMMAND, undefined)}
    >
      <Link2 class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.blockType === "h2" && "bg-accent")}
      aria-label={m.editor_block_heading({ level: "2" })}
      onclick={() => {
        if (!editorInstance) return
        setBlockType(editorInstance, selection.blockType === "h2" ? "paragraph" : "h2")
      }}
    >
      <Heading2 class="size-3.5" />
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class={cn("h-7 w-7", selection.blockType === "h3" && "bg-accent")}
      aria-label={m.editor_block_heading({ level: "3" })}
      onclick={() => {
        if (!editorInstance) return
        setBlockType(editorInstance, selection.blockType === "h3" ? "paragraph" : "h3")
      }}
    >
      <Heading3 class="size-3.5" />
    </Button>
  </div>
{/if}

<!-- Link dialog -->
<Dialog
  bind:open={linkDialogOpen}
  title={m.editor_link_title()}
  description={m.editor_link_description()}
>
  <form onsubmit={handleApplyLink} class="space-y-4">
    <div class="space-y-1.5">
      <label for="link-url-input" class="text-sm font-medium">{m.editor_link_url()}</label>
      <Input
        id="link-url-input"
        type="text"
        bind:value={linkUrl}
        placeholder="https://example.com"
        autofocus
      />
      {#if linkError}
        <p class="text-xs text-destructive">{linkError}</p>
      {/if}
    </div>
    <div class="flex justify-end gap-2">
      {#if linkIsEditing}
        <Button variant="outline" onclick={handleRemoveLink}>
          {m.editor_link_remove()}
        </Button>
      {/if}
      <Button variant="ghost" onclick={() => (linkDialogOpen = false)}>
        {m.common_cancel()}
      </Button>
      <Button type="submit">{m.editor_link_apply()}</Button>
    </div>
  </form>
</Dialog>
