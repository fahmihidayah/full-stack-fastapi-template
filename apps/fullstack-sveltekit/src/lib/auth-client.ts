import { adminClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/svelte"

const getBaseURL = () => {
  if (typeof window !== "undefined") {
    return window.location.origin
  }
  return "http://localhost:3002"
}

export const authClient = createAuthClient({
  baseURL: getBaseURL(),
  plugins: [adminClient()],
})

export const { signIn, signUp, signOut, useSession } = authClient
