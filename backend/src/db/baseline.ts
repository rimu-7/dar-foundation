import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import type postgres from "postgres"
import { pgClient } from "./index.js"

const migrationFolder = new URL("../../drizzle/", import.meta.url)
async function initialMigration() {
  const journal = JSON.parse(
    await readFile(new URL("meta/_journal.json", migrationFolder), "utf8")
  )
  const entry = journal.entries[0] as { when: number; tag: string }
  const content = await readFile(
    new URL(`${entry.tag}.sql`, migrationFolder),
    "utf8"
  )
  return {
    ...entry,
    content,
    hash: createHash("sha256").update(content).digest("hex"),
  }
}

/** Compare real catalog definitions with a temporary copy of the reviewed initial SQL. */
export async function verifyInitialSchema(tx: postgres.TransactionSql) {
  const migration = await initialMigration()
  const tables = [...migration.content.matchAll(/CREATE TABLE "([^"]+)"/g)].map(
    (match) => match[1]!
  )
  // Temporary tables live only on this connection and are dropped before it returns to the pool.
  await tx`SET LOCAL search_path = pg_temp, public`
  const temporarySQL = migration.content
    .replaceAll('CREATE TABLE "', 'CREATE TEMP TABLE "')
    .replaceAll('REFERENCES "public".', 'REFERENCES "pg_temp".')
  for (const statement of temporarySQL.split("--> statement-breakpoint")) {
    if (statement.trim()) await tx.unsafe(statement)
  }
  const [temporary] =
    await tx`SELECT pg_my_temp_schema()::regnamespace::text AS schema`
  async function catalog(namespace: string) {
    const columns =
      await tx`SELECT c.relname AS table_name, a.attname AS column_name,
      format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull AS required,
      pg_get_expr(d.adbin,d.adrelid) AS default_value
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
      LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname=${namespace} AND c.relname=ANY(${tables})
      ORDER BY c.relname,a.attname`
    const constraints =
      await tx`SELECT c.relname AS table_name, k.contype AS kind, pg_get_constraintdef(k.oid) AS definition
      FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=${namespace} AND c.relname=ANY(${tables})`
    const indexes =
      await tx`SELECT c.relname AS table_name, pg_get_indexdef(i.indexrelid) AS definition
      FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=${namespace} AND c.relname=ANY(${tables})`
    const normalize = (definition: string) =>
      definition.replaceAll(/\b(public|pg_temp(?:_\d+)?)\./g, "")
    const rows = [
      ...columns.map((row) => ({ category: "column", ...row })),
      ...constraints.map((row) => ({
        category: "constraint",
        ...row,
        definition: normalize(row.definition),
      })),
      ...indexes.map((row) => ({
        category: "index",
        table_name: row.table_name,
        definition: normalize(row.definition).replace(
          /^CREATE (UNIQUE )?INDEX \S+ ON /,
          "CREATE $1INDEX ON "
        ),
      })),
    ]
      .map((row) => JSON.stringify(row))
      .sort()
    return rows
  }
  const expected = await catalog(String(temporary!.schema))
  const actual = await catalog("public")
  const missing = expected.filter((row) => !actual.includes(row))
  const extra = actual.filter((row) => !expected.includes(row))
  if (missing.length || extra.length)
    throw new Error(
      `Existing schema differs from the initial migration. No baseline was written. Missing/different: ${missing.slice(0, 3).join("; ")}; unexpected: ${extra.slice(0, 3).join("; ")}`
    )
  for (const table of tables)
    await tx.unsafe(`DROP TABLE pg_temp."${table}" CASCADE`)
  return migration
}

export async function baselineExistingDatabase() {
  await pgClient.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(904203)`
    const migration = await verifyInitialSchema(tx)
    await tx`CREATE SCHEMA IF NOT EXISTS drizzle`
    await tx`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`
    const entries =
      await tx`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at`
    if (entries.length) {
      if (entries[0]!.hash !== migration.hash)
        throw new Error(
          "Existing migration history does not match this project"
        )
      console.log("[baseline] Existing migration history preserved.")
      return
    }
    await tx`INSERT INTO drizzle.__drizzle_migrations (hash,created_at) VALUES (${migration.hash},${migration.when})`
    console.log(
      "[baseline] Initial schema verified: columns, defaults, constraints and indexes match. Application records were not modified."
    )
  })
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.env.BASELINE_EXISTING_DATABASE !== "true")
    throw new Error(
      "Set BASELINE_EXISTING_DATABASE=true after backing up the existing database"
    )
  baselineExistingDatabase()
    .catch((error) => {
      console.error(
        "[baseline]",
        error instanceof Error ? error.message : error
      )
      process.exitCode = 1
    })
    .finally(() => pgClient.end({ timeout: 5 }))
}
