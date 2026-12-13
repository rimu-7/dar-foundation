import { and, desc, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { streamSSE } from "hono/streaming"
import { z } from "zod"
import {
  db,
  notifications,
  portalSettings,
  transactionOutbox,
} from "../db/index.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { subscribeDomainInvalidations } from "../lib/realtime.js"
import { type AppBindings, requireAuth } from "../middleware/auth.js"

const patchNotificationSchema = z.object({
  id: z.string().min(1).optional(),
  markAll: z.boolean().optional(),
})

async function fetchUserNotifications(userId: string) {
  const [items, settingsRows, unreadByTypeRows] = await Promise.all([
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        message: notifications.message,
        type: notifications.type,
        href: notifications.href,
        isRead: notifications.isRead,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.recipientUserId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(20),
    db
      .select({ rankingsPublished: portalSettings.rankingsPublished })
      .from(portalSettings)
      .where(eq(portalSettings.id, "global"))
      .limit(1),
    db
      .select({
        type: notifications.type,
        count: sql<number>`COUNT(*)`,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientUserId, userId),
          eq(notifications.isRead, false)
        )
      )
      .groupBy(notifications.type),
  ])

  const byType: Record<string, number> = {}
  let unreadCount = 0
  for (const row of unreadByTypeRows) {
    const count = Number(row.count ?? 0)
    byType[row.type] = count
    unreadCount += count
  }

  return {
    notifications: items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
    unreadCount,
    byType,
    rankingsPublished: Boolean(settingsRows[0]?.rankingsPublished),
  }
}

export const notificationRoutes = new Hono<AppBindings>()

notificationRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!

  const cached = await cachedQuery(
    {
      key: `notif:pg:v2:${session.user.id}`,
      tags: ["notifications", "settings"],
      ttlSeconds: 120,
    },
    () => fetchUserNotifications(session.user.id)
  )

  return c.json(cached.data)
})

notificationRoutes.get("/stream", requireAuth(), (c) => {
  const session = c.get("sessionContext")!
  const userId = session.user.id

  c.header("Cache-Control", "no-cache, no-transform")
  c.header("Content-Encoding", "identity")
  c.header("X-Accel-Buffering", "no")

  return streamSSE(c, async (stream) => {
    let closed = false
    let lastSignature = ""
    let notifTimer: ReturnType<typeof setTimeout> | null = null
    let domainTimer: ReturnType<typeof setTimeout> | null = null
    const pendingTags = new Set<string>()

    const pushSnapshot = async () => {
      if (closed) return
      try {
        const snapshot = await fetchUserNotifications(userId)
        const sig = `${snapshot.unreadCount}:${snapshot.notifications[0]?.id ?? ""}:${JSON.stringify(snapshot.byType)}`
        if (sig === lastSignature) return
        lastSignature = sig
        await stream.writeSSE({
          event: "notifications",
          data: JSON.stringify(snapshot),
        })
      } catch {
        /* Transient DB error; next event or heartbeat will recover. */
      }
    }

    const flushDomainTags = async () => {
      if (closed || pendingTags.size === 0) return
      const tags = Array.from(pendingTags)
      pendingTags.clear()
      try {
        await stream.writeSSE({
          event: "invalidate",
          data: JSON.stringify({ tags, at: Date.now() }),
        })
      } catch {
        /* Stream closing or transient write error. */
      }
    }

    await pushSnapshot()

    const unsubscribe = subscribeDomainInvalidations((event) => {
      if (closed) return
      if (event.tags.includes("notifications")) {
        if (notifTimer) clearTimeout(notifTimer)
        notifTimer = setTimeout(() => {
          void pushSnapshot()
        }, 120)
      }
      const dataTags = event.tags.filter((t) => t !== "notifications")
      if (dataTags.length > 0) {
        for (const tag of dataTags) pendingTags.add(tag)
        if (domainTimer) clearTimeout(domainTimer)
        domainTimer = setTimeout(() => {
          void flushDomainTags()
        }, 150)
      }
    })

    const heartbeat = setInterval(() => {
      if (closed) return
      void stream
        .writeSSE({ event: "ping", data: String(Date.now()) })
        .catch(() => {})
    }, 25_000)

    await new Promise<void>((resolve) => {
      stream.onAbort(() => {
        closed = true
        if (notifTimer) clearTimeout(notifTimer)
        if (domainTimer) clearTimeout(domainTimer)
        clearInterval(heartbeat)
        unsubscribe()
        resolve()
      })
    })
  })
})

notificationRoutes.patch("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = patchNotificationSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { success: false, error: "Invalid notification payload." },
      400
    )
  }

  if (!parsed.data.markAll && !parsed.data.id)
    return c.json({ error: "Specify id or markAll: true." }, 400)
  await db.transaction(async (tx) => {
    if (parsed.data.markAll) {
      await tx
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.recipientUserId, session.user.id),
            eq(notifications.isRead, false)
          )
        )
    } else if (parsed.data.id) {
      await tx
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.id, parsed.data.id),
            eq(notifications.recipientUserId, session.user.id)
          )
        )
    }

    await tx.insert(transactionOutbox).values({ tags: ["notifications"] })
  })
  await invalidateCacheTags("notifications")
  return c.json({ success: true })
})
