<script lang="ts">
  import { enhance } from "$app/forms"
  import { toast } from "svelte-sonner"
  import Button from "#lib/components/ui/Button.svelte"
  import Dialog from "#lib/components/ui/Dialog.svelte"
  import Input from "#lib/components/ui/Input.svelte"
  import PasswordInput from "#lib/components/ui/PasswordInput.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { ActionData, PageData } from "./$types"

  let { data, form }: { data: PageData; form: ActionData } = $props()

  let activeTab = $state<"profile" | "password" | "danger">("profile")
  let deleteConfirmOpen = $state(false)
  let submitting = $state(false)

  $effect(() => {
    if (form?.success) {
      toast.success(form.success)
    } else if (form?.error) {
      toast.error(form.error)
    }
  })
</script>

<svelte:head>
  <title>{m.settings_page_title()}</title>
</svelte:head>

<div class="space-y-6">
  <div>
    <h1 class="text-2xl font-bold tracking-tight">{m.settings_heading()}</h1>
    <p class="text-muted-foreground">{m.settings_subheading()}</p>
  </div>

  <div class="flex gap-2 border-b">
    <button
      type="button"
      onclick={() => (activeTab = "profile")}
      class="border-b-2 px-4 py-2 text-sm font-medium transition-colors {activeTab === 'profile' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}"
    >
      {m.settings_tab_profile()}
    </button>
    <button
      type="button"
      onclick={() => (activeTab = "password")}
      class="border-b-2 px-4 py-2 text-sm font-medium transition-colors {activeTab === 'password' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}"
    >
      {m.settings_tab_password()}
    </button>
    {#if !data.user.is_superuser}
      <button
        type="button"
        onclick={() => (activeTab = "danger")}
        class="border-b-2 px-4 py-2 text-sm font-medium transition-colors {activeTab === 'danger' ? 'border-destructive text-destructive' : 'border-transparent text-muted-foreground hover:text-foreground'}"
      >
        {m.settings_tab_danger_zone()}
      </button>
    {/if}
  </div>

  {#if activeTab === "profile"}
    <div class="max-w-md rounded-lg border bg-card p-6">
      <h2 class="mb-4 text-lg font-semibold">{m.settings_user_info_heading()}</h2>
      <form
        method="POST"
        action="?/updateProfile"
        use:enhance={() => {
          submitting = true
          return async ({ update }) => {
            submitting = false
            await update({ reset: false })
          }
        }}
        class="space-y-4"
      >
        <div class="grid gap-1.5">
          <label for="full_name" class="text-sm font-medium">{m.common_full_name()}</label>
          <Input id="full_name" name="full_name" value={data.user.full_name ?? ""} />
        </div>
        <div class="grid gap-1.5">
          <label for="email" class="text-sm font-medium">{m.common_email()}</label>
          <Input id="email" name="email" type="email" required value={data.user.email} />
        </div>
        <Button type="submit" loading={submitting}>{m.common_save()}</Button>
      </form>
    </div>
  {:else if activeTab === "password"}
    <div class="max-w-md rounded-lg border bg-card p-6">
      <h2 class="mb-4 text-lg font-semibold">{m.settings_change_password_heading()}</h2>
      <form
        method="POST"
        action="?/changePassword"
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
          <label for="current_password" class="text-sm font-medium">{m.settings_current_password()}</label>
          <PasswordInput id="current_password" name="current_password" required />
        </div>
        <div class="grid gap-1.5">
          <label for="new_password" class="text-sm font-medium">{m.settings_new_password()}</label>
          <PasswordInput id="new_password" name="new_password" required minlength={8} />
        </div>
        <div class="grid gap-1.5">
          <label for="confirm_password" class="text-sm font-medium">{m.common_confirm_password()}</label>
          <PasswordInput id="confirm_password" name="confirm_password" required minlength={8} />
        </div>
        <Button type="submit" loading={submitting}>{m.settings_update_password()}</Button>
      </form>
    </div>
  {:else if activeTab === "danger"}
    <div class="max-w-md rounded-lg border border-destructive/40 bg-card p-6">
      <h2 class="text-lg font-semibold text-destructive">{m.settings_delete_account_heading()}</h2>
      <p class="mt-2 text-sm text-muted-foreground">
        {m.settings_delete_account_description()}
      </p>
      <Button
        variant="destructive"
        class="mt-4"
        onclick={() => (deleteConfirmOpen = true)}
      >
        {m.common_delete()}
      </Button>
    </div>
  {/if}
</div>

<Dialog
  bind:open={deleteConfirmOpen}
  title={m.settings_delete_confirm_title()}
>
  <p class="text-sm text-muted-foreground">
    {m.settings_delete_confirm_prefix()}
    <strong class="text-foreground">{m.settings_delete_confirm_strong_deleted()}</strong>
    {m.settings_delete_confirm_suffix()}
  </p>
  <form method="POST" action="?/deleteAccount" use:enhance class="mt-6 flex justify-end gap-2">
    <Button variant="ghost" onclick={() => (deleteConfirmOpen = false)}>
      {m.common_cancel()}
    </Button>
    <Button type="submit" variant="destructive">Confirm</Button>
  </form>
</Dialog>
