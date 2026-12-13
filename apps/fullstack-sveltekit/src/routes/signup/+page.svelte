<script lang="ts">
  import { enhance } from "$app/forms"
  import AuthLayout from "#lib/components/common/AuthLayout.svelte"
  import GoogleLoginButton from "#lib/components/common/GoogleLoginButton.svelte"
  import Button from "#lib/components/ui/Button.svelte"
  import Input from "#lib/components/ui/Input.svelte"
  import PasswordInput from "#lib/components/ui/PasswordInput.svelte"
  import { m } from "#lib/paraglide/messages"
  import type { ActionData, PageData } from "./$types"

  let { data, form }: { data: PageData; form: ActionData } = $props()
  let submitting = $state(false)
</script>

<svelte:head>
  <title>{m.signup_page_title()}</title>
</svelte:head>

<AuthLayout>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col items-center gap-2 text-center">
      <h1 class="text-2xl font-bold">{m.signup_heading()}</h1>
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

      <div class="grid gap-1.5">
        <label for="full_name" class="text-sm font-medium">{m.common_full_name()}</label>
        <Input
          id="full_name"
          name="full_name"
          type="text"
          required
          value={form?.full_name ?? ""}
          placeholder={m.signup_full_name_placeholder()}
          data-testid="full-name-input"
        />
      </div>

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

      <div class="grid gap-1.5">
        <label for="password" class="text-sm font-medium">{m.common_password()}</label>
        <PasswordInput
          id="password"
          name="password"
          required
          minlength={8}
          placeholder="••••••••"
          data-testid="password-input"
        />
      </div>

      <div class="grid gap-1.5">
        <label for="confirm_password" class="text-sm font-medium">{m.common_confirm_password()}</label>
        <PasswordInput
          id="confirm_password"
          name="confirm_password"
          required
          minlength={8}
          placeholder="••••••••"
          data-testid="confirm-password-input"
        />
      </div>

      <Button type="submit" loading={submitting} class="w-full">
        {m.signup_submit()}
      </Button>
    </form>

    {#if data.googleEnabled}
      <GoogleLoginButton />
    {/if}

    <div class="text-center text-sm">
      {m.signup_already_have_account()}
      <a href="/login" class="underline underline-offset-4 hover:text-primary">
        {m.signup_log_in_link()}
      </a>
    </div>
  </div>
</AuthLayout>
