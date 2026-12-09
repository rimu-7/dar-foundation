import { inArray } from "drizzle-orm"
import { db, transactionOutbox } from "../db/index.js"
import { getRedis } from "./redis.js"
export async function flushTransactionOutbox() {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(transactionOutbox)
      .orderBy(transactionOutbox.createdAt)
      .limit(100)
      .for("update", { skipLocked: true })
    if (!rows.length) return 0
    const tags = [...new Set(rows.flatMap((r) => r.tags))]
    const pipeline = getRedis().pipeline()
    for (const tag of tags) pipeline.incr(`dcf:v3:tag:${tag}`)
    const result = await pipeline.exec()
    if (!result || result.some(([error]) => error))
      throw new Error("Cache outbox delivery unavailable")
    await tx.delete(transactionOutbox).where(
      inArray(
        transactionOutbox.id,
        rows.map((r) => r.id)
      )
    )
    return rows.length
  })
}
