import { z } from "zod"
import { mutate } from "./mutate"
import type { ActionResult } from "@/lib/types/action-result"

const saveShiftSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Shift name is required").max(100),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Start time must be HH:mm"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "End time must be HH:mm"),
  gracePeriodMinutes: z.coerce.number().int().min(0).max(180),
  isFlexible: z.boolean(),
  requiredDailyMinutes: z.coerce.number().int().min(60).max(960),
  workingDays: z
    .array(z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]))
    .min(1, "Select at least one working day"),
  isActive: z.boolean(),
})

const assignShiftSchema = z.object({
  shiftId: z.string().min(1, "Select a shift"),
  employeeIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one employee"),
})

export async function saveShift(
  input: z.infer<typeof saveShiftSchema>
): Promise<ActionResult> {
  const parsed = saveShiftSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate(
    input.id ? `/shifts/${encodeURIComponent(input.id)}` : "/shifts",
    input.id ? "PUT" : "POST",
    input
  )
}

export async function assignShift(
  input: z.infer<typeof assignShiftSchema>
): Promise<ActionResult> {
  const parsed = assignShiftSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/shifts/assign", "POST", input)
}
