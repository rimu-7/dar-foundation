import { randomUUID } from "node:crypto"
import { and, eq, gte, inArray, sql } from "drizzle-orm"
import { HTTPException } from "hono/http-exception"
import {
  backgroundJobs,
  db,
  uploadedAssets,
  user,
  type DatabaseTransaction,
} from "../db/index.js"
import { getUTApi } from "./uploadthing.js"
import { assertJobLease } from "./job-context.js"

/** Reserve before decoding/uploading so failed requests also consume the daily abuse budget. */
export async function reserveUpload(
  actorId: string,
  purpose: "employee-photo" | "field-proof",
  bytes: number
) {
  const key = `reservation:${randomUUID()}`
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${"uploads:" + actorId},0))`
    )
    const [usage] = await tx
      .select({
        bytes: sql<number>`COALESCE(SUM(${uploadedAssets.bytes}),0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(uploadedAssets)
      .where(
        and(
          eq(uploadedAssets.uploadedBy, actorId),
          gte(uploadedAssets.createdAt, new Date(Date.now() - 86400000))
        )
      )
    if (
      Number(usage?.bytes ?? 0) + bytes > 64 * 1024 * 1024 ||
      Number(usage?.count ?? 0) >= 40
    )
      throw new HTTPException(429, {
        message: "Daily upload allowance reached. Try again tomorrow.",
      })
    await tx.insert(uploadedAssets).values({
      key,
      url: `urn:upload:${key}`,
      uploadedBy: actorId,
      purpose,
      bytes,
      status: "pending",
    })
  })
  return key
}
export async function claimProfileAsset(
  tx: DatabaseTransaction,
  url: string | null | undefined,
  profileId: string,
  actorId: string,
  currentUrl: string | null = null
) {
  if (url === undefined || url === currentUrl) return
  if (url) {
    const [asset] = await tx
      .select()
      .from(uploadedAssets)
      .where(eq(uploadedAssets.url, url))
      .limit(1)
      .for("update")
    if (
      !asset ||
      asset.status !== "ready" ||
      asset.uploadedBy !== actorId ||
      asset.purpose !== "employee-photo" ||
      (asset.profileId && asset.profileId !== profileId)
    )
      throw new HTTPException(400, {
        message: "Upload this employee's photo through the application first.",
      })
    await tx
      .update(uploadedAssets)
      .set({ profileId })
      .where(eq(uploadedAssets.key, asset.key))
  }
  if (currentUrl) {
    const [old] = await tx
      .update(uploadedAssets)
      .set({ profileId: null, status: "deleting" })
      .where(
        and(
          eq(uploadedAssets.url, currentUrl),
          eq(uploadedAssets.profileId, profileId),
          eq(uploadedAssets.status, "ready")
        )
      )
      .returning({ key: uploadedAssets.key })
    if (old)
      await tx.insert(backgroundJobs).values({
        id: randomUUID(),
        kind: "asset_cleanup",
        dedupeKey: `asset-delete:${old.key}:${randomUUID()}`,
        payload: { key: old.key },
      })
  }
}
export async function cleanAsset(key: string) {
  const asset = await db.transaction(async (tx) => {
    await assertJobLease(tx)
    const [row] = await tx
      .select()
      .from(uploadedAssets)
      .where(eq(uploadedAssets.key, key))
      .limit(1)
      .for("update")
    if (!row || row.status !== "deleting" || row.profileId) return null
    const [referenced] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.image, row.url))
      .limit(1)
    if (referenced) return null
    return row
  })
  if (!asset) return { deleted: false }
  // Only a registered, detached key can reach the provider. Deleting assets cannot be claimed.
  const result = await getUTApi().deleteFiles(asset.key)
  if (!result.success) throw new Error("Asset provider rejected cleanup")
  await db.transaction(async (tx) => {
    await assertJobLease(tx)
    await tx
      .update(uploadedAssets)
      .set({ status: "deleted" })
      .where(
        and(eq(uploadedAssets.key, key), eq(uploadedAssets.status, "deleting"))
      )
  })
  return { deleted: true }
}

/** Expire abandoned avatar uploads. Field proofs remain while their business records may reference them. */
export async function maintainAssets() {
  return db.transaction(async (tx) => {
    const rows = await tx.execute(
      sql`SELECT a.key FROM uploaded_assets a LEFT JOIN "user" u ON u.image=a.url WHERE a.status='ready' AND a.purpose='employee-photo' AND a.profile_id IS NULL AND u.id IS NULL AND a.created_at<now()-interval '24 hours' ORDER BY a.created_at LIMIT 100 FOR UPDATE OF a SKIP LOCKED`
    )
    if (rows.length) {
      const keys = rows.map((row) => String(row.key))
      await tx
        .update(uploadedAssets)
        .set({ status: "deleting" })
        .where(inArray(uploadedAssets.key, keys))
      await tx.insert(backgroundJobs).values(
        keys.map((key) => ({
          id: randomUUID(),
          kind: "asset_cleanup",
          dedupeKey: `asset-expiry:${key}:${randomUUID()}`,
          payload: { key },
        }))
      )
    }
    await tx.execute(
      sql`DELETE FROM uploaded_assets WHERE key IN (SELECT key FROM uploaded_assets WHERE status IN ('deleted','failed','pending') AND created_at<now()-interval '7 days' ORDER BY created_at LIMIT 100)`
    )
    return rows.length
  })
}
