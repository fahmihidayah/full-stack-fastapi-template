<script lang="ts">
  import { toast } from "svelte-sonner"
  import { signIn } from "#lib/auth-client"
  import Button from "#lib/components/ui/Button.svelte"

  let loading = $state(false)

  async function handleGoogleLogin() {
    loading = true
    try {
      await signIn.social({
        provider: "google",
        callbackURL: "/admin",
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google sign-in failed")
      loading = false
    }
  }
</script>

<Button
  variant="outline"
  class="w-full"
  {loading}
  onclick={handleGoogleLogin}
>
  <svg class="size-4" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.74 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.5s4.01 9.3 8.97 9.3c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.14-1.93z"
    />
  </svg>
  Continue with Google
</Button>
