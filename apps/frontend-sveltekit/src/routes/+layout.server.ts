import { env } from "#lib/server/env"
import type { LayoutServerLoad } from "./$types"

export const load: LayoutServerLoad = async ({ locals }) => {
  return {
    user: locals.user,
    projectName: env.PROJECT_NAME,
  }
}
