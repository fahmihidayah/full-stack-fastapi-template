import { getRequestEvent } from "$app/server"
import { sveltekitCookies } from "better-auth/svelte-kit"
import { createBetterAuth } from "./auth-core"

export const auth = createBetterAuth([sveltekitCookies(getRequestEvent)])
