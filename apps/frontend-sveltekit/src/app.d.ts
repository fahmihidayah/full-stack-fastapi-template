import type { UserPublic } from "#lib/client"

declare global {
  namespace App {
    interface Locals {
      user: UserPublic | null
    }
  }
}

export {}
