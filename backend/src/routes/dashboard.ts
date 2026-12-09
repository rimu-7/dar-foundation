import { z } from "zod"
import { boundedSearch, boundedPage } from "../lib/validation.js"
import { dailyDirectory } from "../lib/daily-directory.js"
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import {
  attendanceRecords,
  dailyReports,
  db,
  employeeProfiles,
  leaveRequests,
  monthlyRankingArchives,
  performanceGrades,
  shifts,
  user,
} from "../db/index.js"
import { cachedQuery } from "../lib/cache.js"
import { buildScopedProfileCondition } from "../lib/scoping.js"
import {
  computeLetterGrade,
  formatCheckInLocationLabel,
  getEatDateString,
  getEatMonthRange,
} from "../lib/timezone.js"
import { type AppBindings, requireAuth } from "../middleware/auth.js"

export const dashboardRoutes = new Hono<AppBindings>()

dashboardRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const parsedQuery = z
    .object({
      page: boundedPage.default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
      search: boundedSearch.default(""),
      status: z
        .enum(["all", "present", "late", "absent", "pending_report"])
        .default("all"),
    })
    .safeParse(c.req.query())
  if (!parsedQuery.success)
    return c.json({ error: "Invalid dashboard filters" }, 400)
  const q = parsedQuery.data,
    { page, pageSize } = q
  const todayEat = getEatDateString()
  const monthRange = getEatMonthRange(todayEat)
  const scopedCondition = buildScopedProfileCondition(session)

  const cached = await cachedQuery(
    {
      key: `dashboard:pg:v5:${todayEat}:${session.user.role}:${session.profile?.id ?? session.user.id}:${JSON.stringify(q)}`,
      tags: [
        "employees",
        "shifts",
        "attendance",
        "reports",
        "grades",
        "settings",
        "rankings",
        "leave",
      ],
      ttlSeconds: 300,
    },
    async () => {
      const supProfile = alias(employeeProfiles, "sup_profile")
      const supUser = alias(user, "sup_user")
      const myProfileId =
        session.user.role === "super_admin"
          ? null
          : (session.profile?.id ?? null)
      const canSeeTeamPerf =
        session.user.role === "super_admin" ||
        session.user.role === "supervisor"

      const directory = await dailyDirectory(session, todayEat, {
        page,
        pageSize,
        recent: true,
        search: q.search,
        attendanceStatus: q.status,
      })
      const pageIds = directory.ids.length ? directory.ids : ["__none__"]
      const detailIds = [
        ...new Set([...pageIds, ...(myProfileId ? [myProfileId] : [])]),
      ]
      const [
        staffRows,
        todayAttRows,
        todayRepRows,
        todayGradeRows,
        approvedLeaves,
        myMonthAttRows,
        myLatestGradeRows,
        latestArchiveRows,
      ] = await Promise.all([
        db
          .select({
            id: employeeProfiles.id,
            employeeCode: employeeProfiles.employeeCode,
            name: user.name,
            role: user.role,
            image: user.image,
            jobTitle: employeeProfiles.jobTitle,
            shiftName: shifts.name,
            supervisorName: supUser.name,
          })
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
          .leftJoin(
            supProfile,
            eq(employeeProfiles.supervisorId, supProfile.id)
          )
          .leftJoin(supUser, eq(supProfile.id, supUser.id))
          .where(inArray(employeeProfiles.id, pageIds))
          .orderBy(
            desc(employeeProfiles.createdAt),
            employeeProfiles.employeeCode
          ),

        db
          .select()
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.attendanceDate, todayEat),
              inArray(attendanceRecords.employeeId, detailIds)
            )
          ),

        db
          .select()
          .from(dailyReports)
          .where(
            and(
              eq(dailyReports.reportDate, todayEat),
              inArray(dailyReports.employeeId, detailIds)
            )
          ),

        db
          .select()
          .from(performanceGrades)
          .where(
            and(
              eq(performanceGrades.evaluationDate, todayEat),
              inArray(performanceGrades.employeeId, detailIds)
            )
          ),

        db
          .select({ employeeId: leaveRequests.employeeId })
          .from(leaveRequests)
          .where(
            and(
              inArray(leaveRequests.employeeId, detailIds),
              eq(leaveRequests.status, "approved"),
              lte(leaveRequests.startDate, todayEat),
              gte(leaveRequests.endDate, todayEat)
            )
          ),

        myProfileId
          ? db
              .select({
                totalDays: sql<number>`COUNT(*)`,
                onTimeDays: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'present' THEN 1 ELSE 0 END), 0)`,
              })
              .from(attendanceRecords)
              .where(
                and(
                  eq(attendanceRecords.employeeId, myProfileId),
                  gte(attendanceRecords.attendanceDate, monthRange.start),
                  lte(attendanceRecords.attendanceDate, monthRange.end)
                )
              )
          : Promise.resolve([]),

        myProfileId
          ? db
              .select({
                totalScore: performanceGrades.totalScore,
                letterGrade: performanceGrades.letterGrade,
                isAutoCalculated: performanceGrades.isAutoCalculated,
              })
              .from(performanceGrades)
              .where(
                and(
                  eq(performanceGrades.employeeId, myProfileId),
                  gte(performanceGrades.evaluationDate, monthRange.start),
                  lte(performanceGrades.evaluationDate, monthRange.end)
                )
              )
              .orderBy(desc(performanceGrades.evaluationDate))
              .limit(1)
          : Promise.resolve([]),

        db
          .select({
            periodLabel: monthlyRankingArchives.periodLabel,
            winnerName: monthlyRankingArchives.winnerName,
            winnerLetterGrade: monthlyRankingArchives.winnerLetterGrade,
          })
          .from(monthlyRankingArchives)
          .orderBy(desc(monthlyRankingArchives.periodKey))
          .limit(1),
      ])

      const attMap = new Map(todayAttRows.map((a) => [a.employeeId, a]))
      const repMap = new Map(todayRepRows.map((r) => [r.employeeId, r]))
      const gradeMap = new Map(todayGradeRows.map((g) => [g.employeeId, g]))
      const leaveSet = new Set(approvedLeaves.map((l) => l.employeeId))

      const dailyBoard = staffRows.map((s) => {
        const att = attMap.get(s.id) ?? null
        const rep = repMap.get(s.id) ?? null
        const grade = gradeMap.get(s.id) ?? null
        const isOnLeave = leaveSet.has(s.id)
        const reportStatus = rep?.status ?? (isOnLeave ? "on_leave" : "pending")
        const attendanceStatus = att?.checkInAt
          ? att.status
          : isOnLeave
            ? "on_leave"
            : "absent"

        return {
          id: s.id,
          employeeCode: s.employeeCode,
          name: s.name,
          image: s.image ?? null,
          jobTitle: s.jobTitle,
          shiftName: s.shiftName ?? "Unassigned",
          supervisorName: s.supervisorName ?? "—",
          attendanceStatus,
          checkInAt: att?.checkInAt ? att.checkInAt.toISOString() : null,
          checkOutAt: att?.checkOutAt ? att.checkOutAt.toISOString() : null,
          lateMinutes: att?.lateMinutes ?? 0,
          workedMinutes: att?.workedMinutes ?? 0,
          locationLabel: att
            ? formatCheckInLocationLabel({
                lat: att.checkInLat,
                lng: att.checkInLng,
                accuracy: att.checkInAccuracy,
                manualLocation: att.checkInManualLocation,
              })
            : "—",
          reportStatus,
          morningWorkLocation: rep?.morningWorkLocation ?? null,
          totalScore: grade?.totalScore ?? null,
          letterGrade: grade?.letterGrade ?? null,
        }
      })

      dailyBoard.sort((a, b) => {
        const aTime = Math.max(
          a.checkOutAt ? Date.parse(a.checkOutAt) : 0,
          a.checkInAt ? Date.parse(a.checkInAt) : 0
        )
        const bTime = Math.max(
          b.checkOutAt ? Date.parse(b.checkOutAt) : 0,
          b.checkInAt ? Date.parse(b.checkInAt) : 0
        )
        return bTime - aTime
      })

      let monthRankings: Array<{
        employeeId: string
        employeeCode: string
        name: string
        image: string | null
        jobTitle: string
        avgScore: number
        avgLetterGrade: string
        count: number
      }> = []

      if (canSeeTeamPerf) {
        const ranked = (ascending: boolean) =>
          db
            .select({
              employeeId: performanceGrades.employeeId,
              employeeCode: employeeProfiles.employeeCode,
              name: user.name,
              image: user.image,
              jobTitle: employeeProfiles.jobTitle,
              avgScoreRaw: sql<number>`ROUND(AVG(${performanceGrades.totalScore}), 1)`,
              evalCount: sql<number>`COUNT(*)`,
            })
            .from(performanceGrades)
            .innerJoin(
              employeeProfiles,
              eq(performanceGrades.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .where(
              and(
                scopedCondition,
                eq(performanceGrades.isAutoCalculated, false),
                gte(performanceGrades.evaluationDate, monthRange.start),
                lte(performanceGrades.evaluationDate, monthRange.end)
              )
            )
            .groupBy(
              performanceGrades.employeeId,
              employeeProfiles.employeeCode,
              user.name,
              user.image,
              employeeProfiles.jobTitle
            )
            .orderBy(
              ascending
                ? sql`AVG(${performanceGrades.totalScore}) ASC`
                : desc(sql`AVG(${performanceGrades.totalScore})`),
              employeeProfiles.employeeCode
            )
            .limit(5)
        const extremes = (
          await Promise.all([ranked(false), ranked(true)])
        ).flat()
        const rankRows = [
          ...new Map(extremes.map((row) => [row.employeeId, row])).values(),
        ]

        monthRankings = rankRows
          .map((item) => {
            const avgScore = Number(item.avgScoreRaw ?? 0)
            return {
              employeeId: item.employeeId,
              employeeCode: item.employeeCode,
              name: item.name,
              image: item.image ?? null,
              jobTitle: item.jobTitle,
              avgScore,
              avgLetterGrade: computeLetterGrade(Math.round(avgScore)),
              count: Number(item.evalCount ?? 0),
            }
          })
          .sort(
            (a, b) =>
              b.avgScore - a.avgScore ||
              a.employeeCode.localeCompare(b.employeeCode)
          )
      }

      const myAtt = myProfileId ? (attMap.get(myProfileId) ?? null) : null
      const myRep = myProfileId ? (repMap.get(myProfileId) ?? null) : null
      const myGrade = myProfileId ? (gradeMap.get(myProfileId) ?? null) : null
      const attAgg = myMonthAttRows[0]
      const myAttendanceDays = Number(attAgg?.totalDays ?? 0)
      const myOnTimeDays = Number(attAgg?.onTimeDays ?? 0)
      const myOnTimeRate =
        myAttendanceDays > 0
          ? Math.round((myOnTimeDays / myAttendanceDays) * 100)
          : 0
      const latestPersonalGrade = myLatestGradeRows[0] ?? null
      const latestArchive = latestArchiveRows[0] ?? null

      return {
        todayEat,
        rankingsPublished: true,
        rankingsSettingPublished: session.rankingsPublished,
        pagination: directory.pagination,
        filters: { search: q.search, status: q.status },
        kpis: {
          totalEmployees: directory.counts.total,
          presentToday: directory.counts.present,
          absentToday: directory.counts.absent,
          lateArrivals: directory.counts.late,
          checkedOutToday: directory.counts.checkedOut,
          pendingReports: directory.counts.missing + directory.counts.morning,
          awaitingGrading: directory.counts.reviewable,
        },
        dailyBoard,
        topPerformers: canSeeTeamPerf ? monthRankings.slice(0, 5) : [],
        attentionNeeded: canSeeTeamPerf
          ? monthRankings
              .filter((r) => r.avgScore < 70)
              .slice(-5)
              .reverse()
          : [],
        personalSummary: {
          todayAttendance: myAtt
            ? {
                status: myAtt.status,
                checkInAt: myAtt.checkInAt
                  ? myAtt.checkInAt.toISOString()
                  : null,
                checkOutAt: myAtt.checkOutAt
                  ? myAtt.checkOutAt.toISOString()
                  : null,
                lateMinutes: myAtt.lateMinutes,
                workedMinutes: myAtt.workedMinutes,
                checkInManualLocation: myAtt.checkInManualLocation,
                checkInLat: myAtt.checkInLat,
                checkInLng: myAtt.checkInLng,
              }
            : null,
          todayReport: myRep
            ? {
                status: myRep.status,
                morningSubmittedAt: myRep.morningSubmittedAt
                  ? myRep.morningSubmittedAt.toISOString()
                  : null,
                eveningSubmittedAt: myRep.eveningSubmittedAt
                  ? myRep.eveningSubmittedAt.toISOString()
                  : null,
                morningWorkLocation: myRep.morningWorkLocation,
              }
            : null,
          todayGrade: myGrade
            ? {
                totalScore: myGrade.totalScore,
                letterGrade: myGrade.letterGrade,
                remarks: myGrade.remarks,
                isAutoCalculated: myGrade.isAutoCalculated,
              }
            : null,
          monthDaysPresent: myAttendanceDays,
          monthOnTimeRate: myOnTimeRate,
          latestGrade: latestPersonalGrade?.letterGrade ?? null,
          latestScore: latestPersonalGrade?.totalScore ?? null,
          latestGradeIsProvisional:
            latestPersonalGrade?.isAutoCalculated ?? false,
          latestFinalizedLabel: latestArchive?.periodLabel ?? null,
          latestChampionName: latestArchive?.winnerName ?? null,
          latestChampionGrade: latestArchive?.winnerLetterGrade ?? null,
        },
      }
    }
  )

  return c.json(cached.data)
})
