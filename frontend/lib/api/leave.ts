import type { ActionResult } from "@/lib/types/action-result"
import { safeHttpsUrl } from "@/lib/validation"
import { z } from "zod"
import { mutate } from "./mutate"

const submitLeaveSchema = z.object({
  leaveType: z.enum([
    "sick",
    "annual",
    "field_transit",
    "emergency",
    "excused",
  ]),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  reason: z
    .string()
    .trim()
    .min(5, "Please explain the leave/excuse reason (min 5 characters)")
    .max(2000),
  attachmentUrls: z.array(safeHttpsUrl).max(3).optional().default([]),
})

const reviewLeaveSchema = z.object({
  requestId: z.string().trim().min(1),
  decision: z.enum(["approved", "rejected"]),
  reviewerNote: z.string().trim().max(1000).optional().default(""),
})

export async function submitLeaveRequest(
  input: z.infer<typeof submitLeaveSchema>
): Promise<ActionResult> {
  const parsed = submitLeaveSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/leave", "POST", input)
}

export async function updateLeaveRequest(
  requestId: string,
  input: z.infer<typeof submitLeaveSchema>
): Promise<ActionResult> {
  const parsed = submitLeaveSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  return mutate(
    `/leave/${encodeURIComponent(requestId)}`,
    "PATCH",
    parsed.data
  )
}

export async function reviewLeaveRequest(
  input: z.infer<typeof reviewLeaveSchema>
): Promise<ActionResult> {
  const parsed = reviewLeaveSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate(
    `/leave/${encodeURIComponent(input.requestId)}/review`,
    "PATCH",
    input
  )
}

export async function cancelLeaveRequest(
  requestId: string
): Promise<ActionResult> {
  return mutate(
    `/leave/${encodeURIComponent(requestId)}/cancel`,
    "POST",
    undefined
  )
}
