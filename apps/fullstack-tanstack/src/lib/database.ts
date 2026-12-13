import "dotenv/config"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import { databaseRelations } from "@/db/relations"
import { env } from "@/env"

export const databaseClient = postgres(env.DATABASE_URL, {
  max: env.DB_POOL_MAX,
  idle_timeout: env.DB_IDLE_TIMEOUT_SECONDS,
  connect_timeout: env.DB_CONNECT_TIMEOUT_SECONDS,
})

export const db = drizzle({
  client: databaseClient,
  relations: databaseRelations,
})
