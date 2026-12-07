export type { UserPublic, UsersPublic } from "@/lib/auth-session"

export interface UserCreate {
  email: string
  password: string
  full_name?: string | null
  is_superuser?: boolean
  is_active?: boolean
}

export interface UserUpdateMe {
  full_name?: string | null
  email?: string | null
}

export interface UpdatePassword {
  current_password: string
  new_password: string
}

export interface UserRegister {
  email: string
  password: string
  full_name?: string | null
}

export interface LoginCredentials {
  username: string
  password: string
}
