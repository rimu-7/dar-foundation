import type { ActionResult } from "@/lib/types/action-result"
import { safeHttpsUrl } from "@/lib/validation"
import { z } from "zod"
import { mutate } from "./mutate"

const morningReportSchema = z.object({
  expectedReportDate: z.iso.date(),
  plannedActivities: z
    .string()
    .trim()
    .min(5, "Please describe your morning planned activities (min 5 chars)")
    .max(3000),
  morningWorkLocation: z.string().trim().max(255).optional().default(""),
})

const eveningReportSchema = z.object({
  expectedReportDate: z.iso.date(),
  completedActivities: z
    .string()
    .trim()
    .min(5, "Please describe your completed activities (min 5 chars)")
    .max(3000),
  pendingActivities: z
    .string()
    .trim()
    .min(2, "Please enter pending activities (or 'None')")
    .max(2000),
  challengesAndComments: z.string().trim().max(2000).optional().default(""),
  attachmentUrls: z.array(safeHttpsUrl).max(3).optional().default([]),
})

export async function submitMorningReport(
  input: z.infer<typeof morningReportSchema>
): Promise<ActionResult> {
  const parsed = morningReportSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/reports/daily/morning", "POST", input)
}

export async function submitEveningReport(
  input: z.infer<typeof eveningReportSchema>
): Promise<ActionResult> {
  const parsed = eveningReportSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/reports/daily/evening", "POST", input)
}
