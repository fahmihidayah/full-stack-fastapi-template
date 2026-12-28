import { building } from "$app/environment"
import { type Handle, sequence } from "@sveltejs/kit/hooks"
import { UsersService } from "#lib/client"
import { paraglideMiddleware } from "#lib/paraglide/server"
import {
  clearAuthTokenCookie,
  getAuthToken,
  getServerApiClient,
} from "#lib/server/api-client"

const paraglideHandle: Handle = ({ event, resolve }) =>
  paraglideMiddleware(event.request, ({ locale }) =>
    resolve(event, {
      transformPageChunk: ({ html }) =>
        html.replace("%paraglide.lang%", locale),
    }),
  )

const authHandle: Handle = async ({ event, resolve }) => {
  event.locals.user = null

  if (!building) {
    const token = getAuthToken(event.cookies)
    if (token) {
      try {
        const client = getServerApiClient(event.cookies, {
          authenticated: true,
        })
        const response = await UsersService.readUserMe({ client })
        event.locals.user = response.data
      } catch {
        clearAuthTokenCookie(event.cookies)
        event.locals.user = null
      }
    }
  }

  return resolve(event)
}

export const handle: Handle = sequence(paraglideHandle, authHandle)
