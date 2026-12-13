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
  <title>{m.login_page_title()}</title>
</svelte:head>

<AuthLayout>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col items-center gap-2 text-center">
      <h1 class="text-2xl font-bold">{m.login_heading()}</h1>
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
        <label for="username" class="text-sm font-medium">{m.common_email()}</label>
        <Input
          id="username"
          name="username"
          type="email"
          required
          value={form?.username ?? ""}
          placeholder="user@example.com"
          data-testid="email-input"
        />
      </div>

      <div class="grid gap-1.5">
        <div class="flex items-center justify-between">
          <label for="password" class="text-sm font-medium">{m.common_password()}</label>
          <a href="/recover-password" class="text-xs underline underline-offset-4 hover:text-primary">
            {m.login_forgot_password()}
          </a>
        </div>
        <PasswordInput
          id="password"
          name="password"
          required
          placeholder="••••••••"
          data-testid="password-input"
        />
      </div>

      <Button type="submit" loading={submitting} class="w-full">
        {m.login_submit()}
      </Button>
    </form>

    {#if data.googleEnabled}
      <div class="relative text-center text-xs after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
        <span class="relative z-10 bg-background px-2 text-muted-foreground">or</span>
      </div>
      <GoogleLoginButton />
    {/if}

    <div class="text-center text-sm">
      {m.login_no_account()}
      <a href="/signup" class="underline underline-offset-4 hover:text-primary">
        {m.login_sign_up_link()}
      </a>
    </div>
  </div>
</AuthLayout>
