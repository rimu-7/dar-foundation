import type { ActionResult } from "@/lib/types/action-result"
import { safeHttpsUrl } from "@/lib/validation"
import { z } from "zod"
import { apiRequest } from "./client"
import { mutate } from "./mutate"

const optionalPhotoUrlSchema = safeHttpsUrl.nullable().optional()

const registerEmployeeSchema = z.object({
  name: z.string().trim().min(2, "Full name is required").max(120),
  email: z
    .string()
    .trim()
    .max(255)
    .optional()
    .transform((v) => v?.toLowerCase() ?? ""),
  image: optionalPhotoUrlSchema,
  departmentId: z.string().min(1, "Select a department"),
  jobTitle: z.string().trim().min(2, "Job title is required").max(120),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required (used as the initial login password)")
    .max(30)
    .refine((value) => value.replace(/\s+/g, "").length >= 8, {
      message:
        "Phone number must be at least 8 characters (used as the initial login password)",
    }),
  role: z.enum(["super_admin", "supervisor", "employee"]),
  supervisorId: z.string().nullable().optional(),
  shiftId: z.string().nullable().optional(),
  hireDate: z.iso.date().optional(),
})

const updateEmployeeSchema = z.object({
  profileId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().min(1, "Work email is required").max(254).optional(),
  image: optionalPhotoUrlSchema,
  departmentId: z.string().min(1),
  jobTitle: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().default(""),
  role: z.enum(["super_admin", "supervisor", "employee"]),
  supervisorId: z.string().nullable().optional(),
  shiftId: z.string().nullable().optional(),
  hireDate: z.iso.date(),
  isAdminDelegate: z.boolean().optional(),
})

const toggleStatusSchema = z.object({
  profileId: z.string().min(1),
  isActive: z.boolean(),
})

const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().default(""),
})

const updateDepartmentSchema = z.object({
  departmentId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean(),
})

export interface RegisteredEmployeeCredential {
  id: string
  employeeCode: string
  name: string
  email: string
  phone: string
  role: "super_admin" | "supervisor" | "employee"
  jobTitle: string
  departmentName: string
  shiftName: string | null
  hireDate: string
  temporaryPassword: string
  activationExpiresAt: string
}

export async function registerEmployee(
  input: z.infer<typeof registerEmployeeSchema>
): Promise<ActionResult<RegisteredEmployeeCredential>> {
  const parsed = registerEmployeeSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate<RegisteredEmployeeCredential>("/employees", "POST", input)
}

export async function updateEmployee(
  input: z.infer<typeof updateEmployeeSchema>
): Promise<ActionResult> {
  const parsed = updateEmployeeSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate(
    `/employees/${encodeURIComponent(input.profileId)}`,
    "PATCH",
    input
  )
}

export async function toggleEmployeeStatus(
  input: z.infer<typeof toggleStatusSchema>
): Promise<ActionResult> {
  const parsed = toggleStatusSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate(
    `/employees/${encodeURIComponent(input.profileId)}/status`,
    "PATCH",
    input
  )
}

export async function deleteEmployee(profileId: string): Promise<ActionResult> {
  if (!profileId.trim()) {
    return { success: false, error: "Invalid employee ID." }
  }
  return mutate(`/employees/${encodeURIComponent(profileId)}`, "DELETE")
}

export async function createDepartment(
  input: z.infer<typeof createDepartmentSchema>
): Promise<ActionResult> {
  const parsed = createDepartmentSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/departments", "POST", input)
}

export async function updateDepartment(
  input: z.infer<typeof updateDepartmentSchema>
): Promise<ActionResult> {
  const parsed = updateDepartmentSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate(
    `/departments/${encodeURIComponent(input.departmentId)}`,
    "PATCH",
    input
  )
}

export interface PasswordResetRequestItem {
  id: string
  userId: string
  email: string
  note: string | null
  status: string
  requestedAt: string
  name: string
  role: string
  image: string | null
  employeeCode: string | null
  jobTitle: string | null
  departmentName: string | null
}

export async function fetchPasswordResetRequests(): Promise<
  PasswordResetRequestItem[]
> {
  const res = await apiRequest<{
    success: boolean
    data: PasswordResetRequestItem[]
  }>("/employees/password-reset-requests")
  return res.data ?? []
}

export async function dismissPasswordResetRequest(
  requestId: string
): Promise<ActionResult> {
  return mutate(
    `/employees/password-reset-requests/${encodeURIComponent(requestId)}/dismiss`,
    "POST",
    {}
  )
}

export async function reissueEmployeeActivation(
  profileId: string,
  temporaryPassword?: string
): Promise<
  ActionResult<{ temporaryPassword: string; activationExpiresAt: string }>
> {
  const trimmed = temporaryPassword?.trim()
  return mutate(
    `/employees/${encodeURIComponent(profileId)}/activation`,
    "POST",
    trimmed ? { temporaryPassword: trimmed } : {}
  )
}
