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
): Promise<
  ActionResult<{
    workedMinutes: number
    areaName: string | null
    isEarlyCheckout?: boolean
    earlyCheckoutMinutes?: number
    isLateCheckout?: boolean
    lateCheckoutMinutes?: number
    checkoutUndoCount?: number
    canUndoCheckOut?: boolean
  }>
> {
  const parsed = locationPayloadSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{
    workedMinutes: number
    areaName: string | null
    isEarlyCheckout?: boolean
    earlyCheckoutMinutes?: number
    isLateCheckout?: boolean
    lateCheckoutMinutes?: number
    checkoutUndoCount?: number
    canUndoCheckOut?: boolean
  }>("/attendance/check-out", "POST", input)
}

const undoCheckOutSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please explain why you are undoing check-out (min 5 characters).")
    .max(300, "Reason must be 300 characters or less."),
})

export async function undoCheckOut(
  input: z.infer<typeof undoCheckOutSchema>
): Promise<ActionResult<{ undoCount: number; remainingUndos: number }>> {
  const parsed = undoCheckOutSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please provide a brief reason.",
    }
  return mutate<{ undoCount: number; remainingUndos: number }>(
    "/attendance/undo-check-out",
    "POST",
    parsed.data
  )
}

export async function editTodayAttendanceNote(input: {
  notes: string
}): Promise<ActionResult<{ notes: string | null }>> {
  const trimmed = input.notes.trim()
  if (trimmed.length > 500) {
    return { success: false, error: "Note must be 500 characters or less." }
  }
  return mutate<{ notes: string | null }>("/attendance/today/note", "PATCH", {
    notes: trimmed,
  })
}

export async function adminReopenAttendance(
  recordId: string,
  input: { reason: string }
): Promise<ActionResult> {
  const parsed = undoCheckOutSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Please provide a brief reason (min 5 characters).",
    }
  return mutate(
    `/attendance/${encodeURIComponent(recordId)}/admin-reopen`,
    "POST",
    parsed.data
  )
}

const adminAdjustSchema = z.object({
  checkInTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Check-in time must be HH:mm.")
    .optional(),
  checkOutTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Check-out time must be HH:mm.")
    .nullable()
    .optional(),
  checkInManualLocation: z.string().trim().max(255).nullable().optional(),
  checkOutManualLocation: z.string().trim().max(255).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  reason: z
    .string()
    .trim()
    .min(5, "Please provide a brief admin reason (min 5 characters).")
    .max(300),
})

export async function adminAdjustAttendance(
  recordId: string,
  input: z.infer<typeof adminAdjustSchema>
): Promise<ActionResult> {
  const parsed = adminAdjustSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  return mutate(
    `/attendance/${encodeURIComponent(recordId)}/admin-adjust`,
    "PATCH",
    parsed.data
  )
}
