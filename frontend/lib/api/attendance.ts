import { z } from "zod"
import { mutate } from "./mutate"
import type { ActionResult } from "@/lib/types/action-result"

const locationPayloadSchema = z
  .object({
    mode: z.enum(["gps", "manual"]),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    accuracy: z.number().int().min(0).max(100000).nullable().optional(),
    manualLocation: z.string().trim().max(255).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "gps" && (val.lat == null || val.lng == null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "GPS coordinates are required when using GPS mode.",
      })
    }
    if (
      val.mode === "manual" &&
      (!val.manualLocation || val.manualLocation.trim().length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a manual work location (at least 2 characters).",
      })
    }
  })

export async function checkIn(
  input: z.infer<typeof locationPayloadSchema>
): Promise<
  ActionResult<{ status: string; lateMinutes: number; areaName: string | null }>
> {
  const parsed = locationPayloadSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{
    status: string
    lateMinutes: number
    areaName: string | null
  }>("/attendance/check-in", "POST", input)
}

export async function checkOut(
  input: z.infer<typeof locationPayloadSchema>
): Promise<ActionResult<{ workedMinutes: number; areaName: string | null }>> {
  const parsed = locationPayloadSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ workedMinutes: number; areaName: string | null }>(
    "/attendance/check-out",
    "POST",
    input
  )
}
