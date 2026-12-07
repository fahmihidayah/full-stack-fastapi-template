import { useState } from "react"
import { FcGoogle } from "react-icons/fc"
import { LoadingButton } from "@/components/ui/loading-button"
import useCustomToast from "@/hooks/useCustomToast"
import { authClient } from "@/lib/auth-client"

interface GoogleLoginButtonProps {
  label?: string
}

export function GoogleLoginButton({
  label = "Continue with Google",
}: GoogleLoginButtonProps) {
  const [isLoading, setIsLoading] = useState(false)
  const { showErrorToast } = useCustomToast()

  const handleGoogleSignIn = async () => {
    if (isLoading) return
    setIsLoading(true)
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/admin",
      })
      if (result?.error) {
        showErrorToast(result.error.message || "Failed to sign in with Google")
        setIsLoading(false)
      }
    } catch (err) {
      showErrorToast(
        err instanceof Error ? err.message : "Failed to sign in with Google",
      )
      setIsLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
        <span className="relative z-10 bg-background px-2 text-muted-foreground">
          Or continue with
        </span>
      </div>

      <LoadingButton
        type="button"
        variant="outline"
        className="w-full"
        loading={isLoading}
        onClick={handleGoogleSignIn}
        data-testid="google-login-button"
      >
        <FcGoogle className="mr-2 h-4 w-4" />
        {label}
      </LoadingButton>
    </div>
  )
}
