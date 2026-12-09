import { z } from "zod"
import { mutate } from "./mutate"
import type { ActionResult } from "@/lib/types/action-result"
import { isValidPeriodKey } from "@/lib/timezone"

const generateArchiveSchema = z.object({
  periodKey: z
    .string()
    .trim()
    .refine(isValidPeriodKey, "Select a valid month (YYYY-MM)."),
  notes: z.string().trim().max(500).optional(),
})

export async function generateMonthlyRankingArchive(
  input: z.infer<typeof generateArchiveSchema>
): Promise<ActionResult<{ periodKey: string; totalRankedStaff: number }>> {
  const parsed = generateArchiveSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ periodKey: string; totalRankedStaff: number }>(
    "/rankings/archives",
    "POST",
    input
  )
}
