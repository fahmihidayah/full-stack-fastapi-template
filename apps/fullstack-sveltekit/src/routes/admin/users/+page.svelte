<script lang="ts">
  import { enhance } from "$app/forms"
  import { Pencil, Plus, Trash2 } from "@lucide/svelte"
  import { toast } from "svelte-sonner"
  import Badge from "#lib/components/ui/Badge.svelte"
  import Button from "#lib/components/ui/Button.svelte"
  import Dialog from "#lib/components/ui/Dialog.svelte"
  import Input from "#lib/components/ui/Input.svelte"
  import PasswordInput from "#lib/components/ui/PasswordInput.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { UserPublic } from "#lib/server/auth-session"
  import type { ActionData, PageData } from "./$types"

  let { data, form }: { data: PageData; form: ActionData } = $props()

  let addOpen = $state(false)
  let editingUser = $state<UserPublic | null>(null)
  let editOpen = $state(false)
  let deletingUser = $state<UserPublic | null>(null)
  let deleteOpen = $state(false)
  let submitting = $state(false)

  const totalPages = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)))

  $effect(() => {
    if (form?.success) {
      toast.success(form.success)
      addOpen = false
      editOpen = false
      deleteOpen = false
    } else if (form?.error) {
      toast.error(form.error)
    }
  })

  function openEdit(user: UserPublic) {
    editingUser = user
    editOpen = true
  }

  function openDelete(user: UserPublic) {
    deletingUser = user
    deleteOpen = true
  }
</script>

<svelte:head>
  <title>{m.admin_page_title()}</title>
</svelte:head>

<div class="space-y-6">
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div>
      <h1 class="text-2xl font-bold tracking-tight">{m.admin_heading()}</h1>
      <p class="text-muted-foreground">{m.admin_subheading()}</p>
    </div>
    <Button onclick={() => (addOpen = true)}>
      <Plus class="size-4" />
      <span>{m.admin_add_user()}</span>
    </Button>
  </div>

  <div class="overflow-x-auto rounded-lg border bg-card">
    <table class="w-full text-left text-sm">
      <thead class="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
        <tr>
          <th class="px-4 py-3">{m.common_full_name()}</th>
          <th class="px-4 py-3">{m.common_email()}</th>
          <th class="px-4 py-3">{m.admin_col_role()}</th>
          <th class="px-4 py-3">{m.admin_col_status()}</th>
          <th class="px-4 py-3 text-right">{m.common_actions()}</th>
        </tr>
      </thead>
      <tbody class="divide-y">
        {#each data.users as u (u.id)}
          <tr class="hover:bg-muted/20">
            <td class="px-4 py-3 font-medium">
              <div class="flex items-center gap-2">
                <span>{u.full_name || m.common_na()}</span>
                {#if u.id === data.currentUser.id}
                  <Badge variant="outline">{m.admin_badge_you()}</Badge>
                {/if}
              </div>
            </td>
            <td class="px-4 py-3 text-muted-foreground">{u.email}</td>
            <td class="px-4 py-3">
              <Badge variant={u.is_superuser ? "default" : "secondary"}>
                {u.is_superuser ? m.admin_role_superuser() : m.admin_role_user()}
              </Badge>
            </td>
            <td class="px-4 py-3">
              <Badge variant={u.is_active ? "outline" : "destructive"}>
                {u.is_active ? m.admin_status_active() : m.admin_status_inactive()}
              </Badge>
            </td>
            <td class="px-4 py-3 text-right">
              <div class="inline-flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={m.common_edit()}
                  onclick={() => openEdit(u)}
                >
                  <Pencil class="size-4" />
                </Button>
                {#if u.id !== data.currentUser.id}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={m.common_delete()}
                    onclick={() => openDelete(u)}
                  >
                    <Trash2 class="size-4 text-destructive" />
                  </Button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>

    {#if totalPages > 1}
      <div class="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
        <span>{m.table_page_of({ page: String(data.page), total: String(totalPages) })}</span>
        <div class="flex gap-2">
          {#if data.page > 1}
            <a href="?page={data.page - 1}&size={data.pageSize}" class="rounded-md border px-3 py-1 hover:bg-accent">
              {m.posts_prev_page()}
            </a>
          {/if}
          {#if data.page < totalPages}
            <a href="?page={data.page + 1}&size={data.pageSize}" class="rounded-md border px-3 py-1 hover:bg-accent">
              {m.posts_next_page()}
            </a>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

<!-- Add user dialog -->
<Dialog
  bind:open={addOpen}
  title={m.admin_add_user()}
  description={m.admin_add_user_description()}
>
  <form
    method="POST"
    action="?/create"
    use:enhance={() => {
      submitting = true
      return async ({ update }) => {
        submitting = false
        await update()
      }
    }}
    class="space-y-4"
  >
    <div class="grid gap-1.5">
      <label for="add-email" class="text-sm font-medium">{m.common_email()}</label>
      <Input id="add-email" name="email" type="email" required />
    </div>
    <div class="grid gap-1.5">
      <label for="add-name" class="text-sm font-medium">{m.common_full_name()}</label>
      <Input id="add-name" name="full_name" />
    </div>
    <div class="grid gap-1.5">
      <label for="add-password" class="text-sm font-medium">{m.admin_set_password()}</label>
      <PasswordInput id="add-password" name="password" required minlength={8} />
    </div>
    <div class="flex items-center gap-6">
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_superuser" />
        <span>{m.admin_is_superuser()}</span>
      </label>
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_active" checked />
        <span>{m.admin_is_active()}</span>
      </label>
    </div>
    <div class="flex justify-end gap-2">
      <Button variant="ghost" onclick={() => (addOpen = false)}>{m.common_cancel()}</Button>
      <Button type="submit" loading={submitting}>{m.common_save()}</Button>
    </div>
  </form>
</Dialog>

<!-- Edit user dialog -->
<Dialog
  bind:open={editOpen}
  title={m.admin_edit_user()}
  description={m.admin_edit_user_description()}
>
  {#if editingUser}
    <form
      method="POST"
      action="?/update"
      use:enhance={() => {
        submitting = true
        return async ({ update }) => {
          submitting = false
          await update()
        }
      }}
      class="space-y-4"
    >
      <input type="hidden" name="user_id" value={editingUser.id} />
      <div class="grid gap-1.5">
        <label for="edit-email" class="text-sm font-medium">{m.common_email()}</label>
        <Input id="edit-email" name="email" type="email" required value={editingUser.email} />
      </div>
      <div class="grid gap-1.5">
        <label for="edit-name" class="text-sm font-medium">{m.common_full_name()}</label>
        <Input id="edit-name" name="full_name" value={editingUser.full_name ?? ""} />
      </div>
      <div class="flex items-center gap-6">
        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_superuser" checked={editingUser.is_superuser} />
          <span>{m.admin_is_superuser()}</span>
        </label>
        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" checked={editingUser.is_active} />
          <span>{m.admin_is_active()}</span>
        </label>
      </div>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (editOpen = false)}>{m.common_cancel()}</Button>
        <Button type="submit" loading={submitting}>{m.common_save()}</Button>
      </div>
    </form>
  {/if}
</Dialog>

<!-- Delete user dialog -->
<Dialog bind:open={deleteOpen} title={m.admin_delete_user()}>
  {#if deletingUser}
    <p class="text-sm text-muted-foreground">
      {m.admin_delete_user_description_prefix()}
      <strong class="text-foreground">{m.admin_delete_user_description_strong()}</strong>
      {m.admin_delete_user_description_suffix()}
    </p>
    <form method="POST" action="?/delete" use:enhance class="mt-6 flex justify-end gap-2">
      <input type="hidden" name="user_id" value={deletingUser.id} />
      <Button variant="ghost" onclick={() => (deleteOpen = false)}>{m.common_cancel()}</Button>
      <Button type="submit" variant="destructive">{m.common_delete()}</Button>
    </form>
  {/if}
</Dialog>
