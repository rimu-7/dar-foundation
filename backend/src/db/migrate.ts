import { fileURLToPath } from "node:url"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import { db, pgClient } from "./index.js"

try {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  })
  console.log("[migrate] Database migrations applied successfully.")
} catch (error) {
  console.error("[migrate] Migration failed:", error)
  process.exitCode = 1
} finally {
  await pgClient.end({ timeout: 5 })
}
