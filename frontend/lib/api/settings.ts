import { z } from "zod"
import { mutate } from "./mutate"
import type { ActionResult } from "@/lib/types/action-result"

const toggleRankingsSchema = z.object({
  publish: z.boolean(),
})

export async function toggleRankingsPublished(
  input: z.infer<typeof toggleRankingsSchema>
): Promise<ActionResult<{ rankingsPublished: boolean }>> {
  const parsed = toggleRankingsSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ rankingsPublished: boolean }>(
    "/rankings/publish",
    "PATCH",
    input
  )
}
