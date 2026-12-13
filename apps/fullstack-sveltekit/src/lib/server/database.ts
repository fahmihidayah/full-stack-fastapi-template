import "dotenv/config"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import { databaseRelations } from "./db/relations"
import { env } from "./env"

export const databaseClient = postgres(env.DATABASE_URL)

export const db = drizzle({
  client: databaseClient,
  relations: databaseRelations,
})
