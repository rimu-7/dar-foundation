import assert from "node:assert/strict"
import { test } from "node:test"
import { computeAutoRubricBreakdown } from "../src/lib/auto-grading.js"
const input = {
  attendance: {
    status: "present",
    checkInAt: "2026-12-01T06:00:00Z",
    checkOutAt: "2026-12-01T14:00:00Z",
    lateMinutes: 0,
    workedMinutes: 480,
  },
  report: {
    status: "completed",
    plannedActivities: "Plan",
    completedActivities: "Done",
    pendingActivities: null,
    challengesAndComments: null,
    morningSubmittedAt: "2026-12-01T06:05:00Z",
    eveningSubmittedAt: "2026-12-01T14:00:00Z",
  },
}
test("report length cannot earn quality points or improve the provisional score", () => {
  const short = computeAutoRubricBreakdown(input),
    long = computeAutoRubricBreakdown({
      ...input,
      report: {
        ...input.report,
        plannedActivities: "x".repeat(5000),
        completedActivities: "x".repeat(5000),
        challengesAndComments: "x".repeat(2000),
      },
    })
  assert.equal(short.totalScore, long.totalScore)
  assert.equal(short.workQualityScore, 0)
  assert.equal(short.provisional, true)
  assert.equal(short.requiresSupervisorReview, true)
  assert.ok(short.totalScore < 100)
})
