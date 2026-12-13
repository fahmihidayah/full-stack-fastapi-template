import { building } from "$app/env"
import { paraglideMiddleware } from "#lib/paraglide/server"
import { auth } from "#lib/server/auth"
import { toUserPublic } from "#lib/server/auth-session"
import { db } from "#lib/server/database"
import { type Handle, sequence } from "@sveltejs/kit/hooks"
import { svelteKitHandler } from "better-auth/svelte-kit"

const paraglideHandle: Handle = ({ event, resolve }) =>
  paraglideMiddleware(event.request, ({ locale }) =>
    resolve(event, {
      transformPageChunk: ({ html }) => html.replace("%paraglide.lang%", locale),
    }),
  )

const authHandle: Handle = async ({ event, resolve }) => {
  if (!building) {
    try {
      const session = await auth.api.getSession({
        headers: event.request.headers,
      })

      if (session?.user) {
        const dbUser = await db.query.users.findFirst({
          where: { id: session.user.id },
        })
        if (dbUser && !dbUser.banned) {
          event.locals.user = toUserPublic(dbUser)
          event.locals.session = session.session
        } else {
          event.locals.user = null
          event.locals.session = null
        }
      } else {
        event.locals.user = null
        event.locals.session = null
      }
    } catch {
      event.locals.user = null
      event.locals.session = null
    }
  }

  return svelteKitHandler({ event, resolve, auth, building })
}

export const handle: Handle = sequence(paraglideHandle, authHandle)
