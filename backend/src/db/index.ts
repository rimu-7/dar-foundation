import { recordQuery } from "../lib/query-metrics.js"
import { transactionContext } from "../lib/transaction-context.js"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import { env } from "../lib/env.js"
import * as schema from "./schema.js"

declare global {
  var __pgSqlClient: postgres.Sql | undefined
}

function createPgClient() {
  return postgres(env.DATABASE_URL, {
    max: env.DB_POOL_MAX,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: {
      application_name: "habib-management",
      statement_timeout: 30000,
      lock_timeout: 5000,
      idle_in_transaction_session_timeout: 60000,
    },
  })
}

export const pgClient = globalThis.__pgSqlClient ?? createPgClient()
if (env.NODE_ENV !== "production") {
  globalThis.__pgSqlClient = pgClient
}

export const db = drizzle(pgClient, {
  schema,
  logger: { logQuery: recordQuery },
})
export type DatabaseTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
const beginTransaction = db.transaction.bind(db)
db.transaction = ((callback, config) =>
  beginTransaction(
    (tx) => transactionContext.run(tx, () => callback(tx)),
    config
  )) as typeof db.transaction
export * from "./schema.js"
