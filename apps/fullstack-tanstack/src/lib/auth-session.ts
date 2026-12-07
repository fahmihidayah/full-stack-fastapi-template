import { getRequestHeaders } from "@tanstack/react-start/server"
import type { TUser } from "@/features/user/schemas/db"
import { auth } from "@/lib/auth"
import { UNAUTHORIZED_ERROR_PREFIX } from "@/utils"

export interface UserPublic {
  id: string
  email: string
  full_name: string | null
  is_active: boolean
  is_superuser: boolean
  created_at: string | null
}

export interface UsersPublic {
  data: UserPublic[]
  count: number
}

export function toUserPublic(
  user: Pick<
    TUser,
    "id" | "email" | "name" | "role" | "banned" | "createdAt"
  > & {
    createdAt?: Date | string | null
  },
): UserPublic {
  const createdAt =
    user.createdAt instanceof Date
      ? user.createdAt.toISOString()
      : (user.createdAt ?? null)

  return {
    id: user.id,
    email: user.email,
    full_name: user.name || null,
    is_active: !user.banned,
    is_superuser: user.role === "admin",
    created_at: createdAt,
  }
}

export async function getOptionalSession() {
  const headers = getRequestHeaders()
  return auth.api.getSession({ headers })
}

export async function requireSession() {
  const session = await getOptionalSession()
  if (!session?.user) {
    throw new Error(`${UNAUTHORIZED_ERROR_PREFIX}Not authenticated`)
  }
  if (session.user.banned) {
    throw new Error(`${UNAUTHORIZED_ERROR_PREFIX}Inactive user`)
  }
  return session
}

export async function requireAdminSession() {
  const session = await requireSession()
  if (session.user.role !== "admin") {
    throw new Error("The user doesn't have enough privileges")
  }
  return session
}
