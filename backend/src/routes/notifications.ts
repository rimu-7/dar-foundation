import { and, desc, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import {
  db,
  notifications,
  portalSettings,
  transactionOutbox,
} from "../db/index.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { type AppBindings, requireAuth } from "../middleware/auth.js"

const patchNotificationSchema = z.object({
  id: z.string().min(1).optional(),
  markAll: z.boolean().optional(),
})

export const notificationRoutes = new Hono<AppBindings>()

notificationRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!

  const cached = await cachedQuery(
    {
      key: `notif:pg:v1:${session.user.id}`,
      tags: ["notifications", "settings"],
      ttlSeconds: 300,
    },
    async () => {
      const [items, settingsRows, unread] = await Promise.all([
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
          .where(eq(notifications.recipientUserId, session.user.id))
          .orderBy(desc(notifications.createdAt))
          .limit(20),
        db
          .select({ rankingsPublished: portalSettings.rankingsPublished })
          .from(portalSettings)
          .where(eq(portalSettings.id, "global"))
          .limit(1),
        db
          .select({ count: sql<number>`COUNT(*)` })
          .from(notifications)
          .where(
            and(
              eq(notifications.recipientUserId, session.user.id),
              eq(notifications.isRead, false)
            )
          ),
      ])

      const serialized = items.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
      }))

      return {
        notifications: serialized,
        unreadCount: Number(unread[0]?.count ?? 0),
        rankingsPublished: Boolean(settingsRows[0]?.rankingsPublished),
      }
    }
  )

  return c.json(cached.data)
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
