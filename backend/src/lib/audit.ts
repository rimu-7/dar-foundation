import { randomUUID } from "node:crypto"
import { auditLogs, db, transactionOutbox } from "../db/index.js"
import { transactionContext } from "./transaction-context.js"
import type { CacheTag } from "./cache.js"

export interface AuditEntryInput {
  actorUserId: string | null
  actorRole: string
  action: string
  entityType: string
  entityId: string
  metadata?: Record<string, unknown> | null
  ipAddress?: string | null
}
const tagsForAction = (action: string): CacheTag[] => {
  const group = action.split(".")[0]
  if (["employee", "department", "shift"].includes(group!))
    return [
      "audit",
      "employees",
      "departments",
      "shifts",
      "attendance",
      "reports",
      "grades",
      "rankings",
      "tasks",
      "leave",
      "notifications",
    ]
  if (group === "attendance")
    return ["audit", "attendance", "reports", "grades", "rankings"]
  if (group === "report" || group === "grade")
    return ["audit", "reports", "grades", "rankings", "notifications"]
  if (group === "task") return ["audit", "tasks", "notifications"]
  if (group === "leave")
    return [
      "audit",
      "leave",
      "reports",
      "grades",
      "rankings",
      "attendance",
      "notifications",
    ]
  if (group?.startsWith("ranking"))
    return ["audit", "rankings", "settings", "notifications"]
  return ["audit"]
}
export async function logAudit(entry: AuditEntryInput): Promise<void> {
  const write = async (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
  ) => {
    await tx.insert(auditLogs).values({
      id: randomUUID(),
      ...entry,
      metadata: entry.metadata ?? null,
      ipAddress: entry.ipAddress ?? null,
    })
    await tx
      .insert(transactionOutbox)
      .values({ tags: tagsForAction(entry.action) })
  }
  const tx = transactionContext.getStore()
  if (tx) await write(tx)
  else await db.transaction(write)
}
