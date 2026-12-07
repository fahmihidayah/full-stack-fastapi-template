import { createFileRoute } from "@tanstack/react-router"
import { sql } from "drizzle-orm"
import { db } from "@/lib/database"

export const Route = createFileRoute("/api/utils/health-check")({
  server: {
    handlers: {
      GET: async () => {
        try {
          await db.execute(sql`SELECT 1`)
          return Response.json({ status: "ok", database: true })
        } catch {
          return Response.json(
            { status: "error", database: false },
            { status: 503 },
          )
        }
      },
    },
  },
})
