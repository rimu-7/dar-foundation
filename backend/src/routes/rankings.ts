import { enqueueJob, publicJob } from "../lib/jobs.js"
import { desc, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import {
  db,
  monthlyRankingArchives,
  monthlyRankingEntries,
  portalSettings,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import {
  computeSqlPeriodRankings,
  fetchDailyBooksRange,
} from "../lib/ranking-archive-server.js"
import {
  addDaysToDateString,
  formatPeriodMonthLabel,
  getEatDateString,
  getEatMonthRange,
  getEatWeekRange,
  isValidPeriodKey,
} from "../lib/timezone.js"
import {
  type AppBindings,
  requireAuth,
  requireRole,
} from "../middleware/auth.js"

const generateArchiveSchema = z.object({
  periodKey: z
    .string()
    .trim()
    .refine(isValidPeriodKey, "Select a valid month (YYYY-MM)."),
  notes: z.string().trim().max(500).optional(),
})

const togglePublishSchema = z.object({
  publish: z.boolean(),
})

export const rankingRoutes = new Hono<AppBindings>()

rankingRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const q = c.req.query()
  const todayEat = getEatDateString()
  const weekRange = getEatWeekRange(todayEat)
  const monthRange = getEatMonthRange(todayEat)
  const currentMonthKey = monthRange.start.slice(0, 7)

  const isAdmin = session.user.role === "super_admin"
  const isSupervisor = session.user.role === "supervisor"
  const canViewTeamRankings = isAdmin || isSupervisor
  const supervisorScopeId = isSupervisor
    ? (session.profile?.id ?? "__none__")
    : null

  const requestedPeriod =
    q.period && isValidPeriodKey(q.period) ? q.period : "latest"
  const validDailyMonth =
    canViewTeamRankings && q.dailyMonth && isValidPeriodKey(q.dailyMonth)
      ? q.dailyMonth
      : null
  const dailyWindowKey = validDailyMonth ?? "last30"
  const requestedDay =
    canViewTeamRankings && q.day && /^\d{4}-\d{2}-\d{2}$/.test(q.day)
      ? q.day
      : null

  const dailyRange = validDailyMonth
    ? (() => {
        const mr = getEatMonthRange(`${validDailyMonth}-01`)
        return {
          start: mr.start,
          end:
            validDailyMonth === currentMonthKey && mr.end > todayEat
              ? todayEat
              : mr.end,
        }
      })()
    : {
        start: addDaysToDateString(todayEat, -29),
        end: todayEat,
      }

  const roleTag = isAdmin
    ? "admin"
    : isSupervisor
      ? `sup:${supervisorScopeId}`
      : `emp:${session.profile?.id ?? "none"}`

  const cached = await cachedQuery(
    {
      key: `rankings:pg:v1:${todayEat}:${requestedPeriod}:${dailyWindowKey}:${requestedDay ?? "auto"}:${roleTag}`,
      tags: ["employees", "attendance", "grades", "settings", "rankings"],
      ttlSeconds: 300,
    },
    async () => {
      const archiveHeaders = await db
        .select()
        .from(monthlyRankingArchives)
        .orderBy(desc(monthlyRankingArchives.periodKey))

      const selectedArchive =
        requestedPeriod !== "latest"
          ? (archiveHeaders.find((a) => a.periodKey === requestedPeriod) ??
            archiveHeaders[0] ??
            null)
          : (archiveHeaders[0] ?? null)

      const selectedEntries = selectedArchive
        ? await db
            .select()
            .from(monthlyRankingEntries)
            .where(eq(monthlyRankingEntries.archiveId, selectedArchive.id))
            .orderBy(monthlyRankingEntries.rankPosition)
        : []

      const myAwards = session.profile?.id
        ? archiveHeaders
            .filter((a) => a.winnerEmployeeId === session.profile!.id)
            .map((a) => ({
              periodKey: a.periodKey,
              periodLabel: a.periodLabel,
              avgScore: Number(a.winnerAvgScore ?? 0),
              letterGrade: a.winnerLetterGrade ?? "A",
            }))
        : []

      const totalDays = Number(monthRange.end.slice(8, 10)) || 30
      const currentDay = Number(todayEat.slice(8, 10)) || 1
      const daysRemaining = Math.max(0, totalDays - currentDay)
      const isArchivedCurrent = archiveHeaders.some(
        (a) => a.periodKey === currentMonthKey
      )

      if (!canViewTeamRankings) {
        return {
          todayEat,
          viewerRole: session.user.role,
          canViewTeamRankings: false,
          rankingsPublished: session.rankingsPublished,
          currentMonthKey,
          selectedPeriodKey: selectedArchive?.periodKey ?? null,
          myAwards,
          archives: archiveHeaders.map((a) => ({
            ...a,
            winnerAvgScore: a.winnerAvgScore ? Number(a.winnerAvgScore) : null,
            generatedAt: a.generatedAt.toISOString(),
            updatedAt: a.updatedAt.toISOString(),
          })),
          selectedArchiveEntries: selectedEntries.map((e) => ({
            ...e,
            avgScore: Number(e.avgScore),
          })),
          daily: null,
          weekly: null,
          monthly: null,
          dailyBooks: [],
          runningMonth: {
            periodKey: currentMonthKey,
            periodLabel: formatPeriodMonthLabel(currentMonthKey),
            isArchived: isArchivedCurrent,
            currentDay,
            totalDays,
            daysRemaining,
            progressPct: Math.min(
              100,
              Math.round((currentDay / totalDays) * 100)
            ),
          },
        }
      }

      const [daily, weekly, monthly, dailyBooks] = await Promise.all([
        computeSqlPeriodRankings(
          requestedDay ?? todayEat,
          requestedDay ?? todayEat,
          { supervisorProfileId: supervisorScopeId }
        ),
        computeSqlPeriodRankings(weekRange.start, weekRange.end, {
          supervisorProfileId: supervisorScopeId,
        }),
        computeSqlPeriodRankings(monthRange.start, monthRange.end, {
          supervisorProfileId: supervisorScopeId,
        }),
        fetchDailyBooksRange(dailyRange.start, dailyRange.end, {
          supervisorProfileId: supervisorScopeId,
        }),
      ])

      return {
        todayEat,
        viewerRole: session.user.role,
        canViewTeamRankings: true,
        rankingsPublished: session.rankingsPublished,
        currentMonthKey,
        selectedPeriodKey: selectedArchive?.periodKey ?? null,
        myAwards,
        archives: archiveHeaders.map((a) => ({
          ...a,
          winnerAvgScore: a.winnerAvgScore ? Number(a.winnerAvgScore) : null,
          generatedAt: a.generatedAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        })),
        selectedArchiveEntries: selectedEntries.map((e) => ({
          ...e,
          avgScore: Number(e.avgScore),
        })),
        daily,
        weekly,
        monthly,
        dailyBooks,
        runningMonth: {
          periodKey: currentMonthKey,
          periodLabel: formatPeriodMonthLabel(currentMonthKey),
          isArchived: isArchivedCurrent,
          currentDay,
          totalDays,
          daysRemaining,
          progressPct: Math.min(
            100,
            Math.round((currentDay / totalDays) * 100)
          ),
        },
      }
    }
  )

  return c.json(cached.data)
})

rankingRoutes.post("/archives", requireRole(["super_admin"]), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = generateArchiveSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid month payload.",
      },
      400
    )
  }

  const periodKey = parsed.data.periodKey

  const job = await enqueueJob({
    kind: "archive",
    requestedBy: session.user.id,
    dedupeKey: `archive:${periodKey}`,
    payload: { periodKey, notes: parsed.data.notes ?? null },
  })
  return c.json({ success: true, data: { job: publicJob(job) } }, 202)
})

rankingRoutes.patch("/publish", requireRole(["super_admin"]), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = togglePublishSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { success: false, error: "Invalid rankings setting payload." },
      400
    )
  }

  const now = new Date()
  const publish = parsed.data.publish

  await db.transaction(async (tx) => {
    await tx
      .insert(portalSettings)
      .values({
        id: "global",
        rankingsPublished: publish,
        rankingsPublishedAt: publish ? now : null,
        rankingsPublishedBy: publish ? session.user.id : null,
      })
      .onConflictDoUpdate({
        target: portalSettings.id,
        set: {
          rankingsPublished: publish,
          rankingsPublishedAt: publish ? now : null,
          rankingsPublishedBy: publish ? session.user.id : null,
        },
      })

    if (publish)
      await tx.execute(
        sql`INSERT INTO notifications (id,recipient_user_id,title,message,type,href,is_read) SELECT gen_random_uuid()::text,id,'Employee Rankings Published',${`Performance rankings are now live for staff review (${getEatDateString(now)}).`},'ranking_published','/rankings',false FROM "user" WHERE banned=false`
      )
    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: publish ? "rankings.publish" : "rankings.unpublish",
      entityType: "portal_settings",
      entityId: "global",
      metadata: { rankingsPublished: publish },
      ipAddress: session.ipAddress,
    })
  })

  await invalidateCacheTags("settings", "notifications", "rankings")
  return c.json({ success: true, data: { rankingsPublished: publish } })
})
