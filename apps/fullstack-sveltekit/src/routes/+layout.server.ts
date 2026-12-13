import { env } from "#lib/server/env"
import type { LayoutServerLoad } from "./$types"

export const load: LayoutServerLoad = async ({ locals }) => {
  return {
    user: locals.user,
    projectName: env.PROJECT_NAME,
    googleEnabled: Boolean(
      env.GOOGLE_AUTH_ENABLED &&
        env.GOOGLE_CLIENT_ID &&
        env.GOOGLE_CLIENT_SECRET,
    ),
  }
}
