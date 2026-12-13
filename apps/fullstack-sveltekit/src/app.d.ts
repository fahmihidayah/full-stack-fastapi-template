import type { UserPublic } from "#lib/server/auth-session"

declare global {
  namespace App {
    interface Locals {
      user: UserPublic | null
      session: {
        id: string
        userId: string
        expiresAt: Date
        token: string
      } | null
    }
  }
}

export {}
