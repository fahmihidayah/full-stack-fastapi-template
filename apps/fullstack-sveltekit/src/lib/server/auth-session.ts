import { error, redirect } from "@sveltejs/kit"
import type { TUser } from "./db/schema/users"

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

export function requireLocalsUser(locals: App.Locals): UserPublic {
  if (!locals.user) {
    redirect(303, "/login")
  }
  if (!locals.user.is_active) {
    redirect(303, "/login")
  }
  return locals.user
}

export function requireLocalsAdmin(locals: App.Locals): UserPublic {
  const user = requireLocalsUser(locals)
  if (!user.is_superuser) {
    error(403, "The user doesn't have enough privileges")
  }
  return user
}
