import type { ActionResult } from "@/lib/types/action-result"
import { z } from "zod"
import { mutate } from "./mutate"

const submitGradeSchema = z.object({
  employeeId: z.string().min(1),
  evaluationDate: z.iso.date(),
  taskCompletionScore: z.coerce.number().int().min(0).max(40),
  workQualityScore: z.coerce.number().int().min(0).max(25),
  timelyReportingScore: z.coerce.number().int().min(0).max(15),
  productivityScore: z.coerce.number().int().min(0).max(10),
  disciplineTeamworkScore: z.coerce.number().int().min(0).max(10),
  remarks: z.string().trim().max(2000).optional().default(""),
})

export async function submitPerformanceGrade(
  input: z.infer<typeof submitGradeSchema>
): Promise<ActionResult<{ totalScore: number; letterGrade: string }>> {
  const parsed = submitGradeSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ totalScore: number; letterGrade: string }>(
    "/grading",
    "POST",
    input
  )
}

const dateOnlySchema = z.object({
  evaluationDate: z.iso.date(),
})

export async function recalculateDayAutoGrades(
  input: z.infer<typeof dateOnlySchema>
): Promise<
  ActionResult<{
    processedCount: number
    updatedCount: number
    skippedManualCount: number
  }>
> {
  const parsed = dateOnlySchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{
    processedCount: number
    updatedCount: number
    skippedManualCount: number
  }>("/grading/recalculate", "POST", input)
}

const resetSingleAutoSchema = z.object({
  employeeId: z.string().min(1),
  evaluationDate: z.iso.date(),
})

export async function resetToAutoGrade(
  input: z.infer<typeof resetSingleAutoSchema>
): Promise<ActionResult<{ totalScore: number; letterGrade: string }>> {
  const parsed = resetSingleAutoSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ totalScore: number; letterGrade: string }>(
    "/grading/reset",
    "POST",
    input
  )
}
