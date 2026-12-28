import { requireLocalsUser } from "#lib/server/api-client"
import type { LayoutServerLoad } from "./$types"

export const load: LayoutServerLoad = async ({ locals }) => {
  const user = requireLocalsUser(locals)
  return { user }
}
