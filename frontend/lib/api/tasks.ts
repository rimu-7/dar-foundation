import type { ActionResult } from "@/lib/types/action-result"
import { safeHttpsUrl } from "@/lib/validation"
import { z } from "zod"
import { mutate } from "./mutate"

const dispatchTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Task title must be at least 3 characters")
    .max(200),
  contentMarkdown: z
    .string()
    .trim()
    .min(5, "Please write the task brief before sending")
    .max(12000),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  dueDate: z
    .union([z.iso.date(), z.literal("")])
    .optional()
    .default(""),
  recipientProfileIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one recipient")
    .max(100, "Select at most 100 recipients per task"),
  parentTaskId: z.string().trim().optional(),
})

const updateTaskStatusSchema = z.object({
  taskId: z.string().trim().min(1),
  status: z.enum(["pending", "in_progress", "completed"]),
  completionNote: z.string().trim().max(2000).optional().default(""),
  completionAttachments: z
    .array(safeHttpsUrl)
    .max(3)
    .optional()
    .default([]),
})

export async function dispatchTask(
  input: z.infer<typeof dispatchTaskSchema>
): Promise<ActionResult<{ createdCount: number }>> {
  const parsed = dispatchTaskSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ createdCount: number }>("/tasks", "POST", {
    ...input,
    recipientIds: input.recipientProfileIds,
  })
}

export async function updateTaskStatus(
  input: z.infer<typeof updateTaskStatusSchema>
): Promise<ActionResult<{ status: string }>> {
  const parsed = updateTaskStatusSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<{ status: string }>(
    `/tasks/${encodeURIComponent(input.taskId)}/status`,
    "PATCH",
    input
  )
}

const reviewTaskSchema = z.object({
  decision: z.enum(["approve", "return"]),
  note: z.string().trim().max(2000).optional().default(""),
})

export async function reviewTask(
  taskId: string,
  input: z.infer<typeof reviewTaskSchema>
): Promise<ActionResult<{ status: string }>> {
  const parsed = reviewTaskSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check your review note.",
    }
  if (parsed.data.decision === "return" && parsed.data.note.length < 5) {
    return {
      success: false,
      error: "Please add a revision note (at least 5 characters) when returning.",
    }
  }
  return mutate<{ status: string }>(
    `/tasks/${encodeURIComponent(taskId)}/review`,
    "POST",
    parsed.data
  )
}

export async function deleteTask(taskId: string): Promise<ActionResult> {
  return mutate(`/tasks/${encodeURIComponent(taskId)}`, "DELETE", undefined)
}

export async function sendTaskReminder(taskId: string): Promise<ActionResult> {
  return mutate(
    `/tasks/${encodeURIComponent(taskId)}/remind`,
    "POST",
    undefined
  )
}

const editTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Task title must be at least 3 characters")
    .max(200),
  contentMarkdown: z
    .string()
    .trim()
    .min(5, "Please write the task brief before saving")
    .max(12000),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  dueDate: z
    .union([z.iso.date(), z.literal(""), z.null()])
    .optional()
    .default(""),
})

export async function updateTask(
  taskId: string,
  input: z.infer<typeof editTaskSchema>
): Promise<ActionResult> {
  const parsed = editTaskSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  return mutate(`/tasks/${encodeURIComponent(taskId)}`, "PATCH", parsed.data)
}
