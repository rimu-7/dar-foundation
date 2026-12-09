import { AsyncLocalStorage } from "node:async_hooks"
const measurements = new AsyncLocalStorage<{
  statements: number
  reads: number
}>()
export function recordQuery(query: string) {
  const current = measurements.getStore()
  if (current) {
    current.statements++
    if (/^\s*(SELECT|WITH)\b/i.test(query)) current.reads++
  }
}
/** Scoped instrumentation for integration checks; never logs SQL parameters or credentials. */
export async function measureDatabaseQueries<T>(fn: () => Promise<T>) {
  const counts = { statements: 0, reads: 0 }
  const result = await measurements.run(counts, fn)
  return { result, ...counts }
}
