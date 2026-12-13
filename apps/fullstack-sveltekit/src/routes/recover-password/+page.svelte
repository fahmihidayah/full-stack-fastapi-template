<script lang="ts">
  import { enhance } from "$app/forms"
  import { toast } from "svelte-sonner"
  import AuthLayout from "#lib/components/common/AuthLayout.svelte"
  import Button from "#lib/components/ui/Button.svelte"
  import Input from "#lib/components/ui/Input.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { ActionData } from "./$types"

  let { form }: { form: ActionData } = $props()
  let submitting = $state(false)

  $effect(() => {
    if (form?.success) {
      toast.success(m.recover_email_sent_success())
    }
  })
</script>

<svelte:head>
  <title>{m.recover_page_title()}</title>
</svelte:head>

<AuthLayout>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col items-center gap-2 text-center">
      <h1 class="text-2xl font-bold">{m.recover_heading()}</h1>
    </div>

    <form
      method="POST"
      use:enhance={() => {
        submitting = true
        return async ({ update }) => {
          submitting = false
          await update()
        }
      }}
      class="grid gap-4"
    >
      {#if form?.error}
        <div class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {form.error}
        </div>
      {/if}
      {#if form?.success}
        <div class="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary">
          {m.recover_email_sent_success()}
        </div>
      {/if}

      <div class="grid gap-1.5">
        <label for="email" class="text-sm font-medium">{m.common_email()}</label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          value={form?.email ?? ""}
          placeholder="user@example.com"
          data-testid="email-input"
        />
      </div>

      <Button type="submit" loading={submitting} class="w-full">
        {m.recover_submit()}
      </Button>
    </form>

    <div class="text-center text-sm">
      {m.recover_remember_password()}
      <a href="/login" class="underline underline-offset-4 hover:text-primary">
        {m.signup_log_in_link()}
      </a>
    </div>
  </div>
</AuthLayout>
