import { DEFAULT_EMPLOYEE_PASSWORD } from "@/lib/employee-email"
import type { ActionResult } from "@/lib/types/action-result"
import { z } from "zod"
import { ApiError, apiRequest } from "./client"
import { mutate } from "./mutate"

const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "Password must be at most 128 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword !== DEFAULT_EMPLOYEE_PASSWORD, {
    message: "Choose a stronger personal password.",
    path: ["newPassword"],
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New password and confirmation do not match.",
    path: ["confirmPassword"],
  })

export async function completeInitialPasswordChange(
  input: z.infer<typeof passwordChangeSchema>
): Promise<ActionResult> {
  const parsed = passwordChangeSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  return mutate("/auth/change-password", "POST", parsed.data)
}

export const changeOwnPassword = completeInitialPasswordChange

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid organization email address."),
  note: z
    .string()
    .trim()
    .max(300, "Note must be 300 characters or fewer.")
    .optional(),
})

export async function requestPasswordReset(
  input: z.infer<typeof forgotPasswordSchema>
): Promise<ActionResult<{ message: string }>> {
  const parsed = forgotPasswordSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Enter a valid organization email address.",
    }
  }
  try {
    const res = await apiRequest<{ success: boolean; message: string }>(
      "/auth/forgot-password-request",
      {
        method: "POST",
        body: JSON.stringify(parsed.data),
      }
    )
    return {
      success: true,
      data: {
        message:
          res.message ||
          "Your password reset request has been sent to the Super Administrator.",
      },
    }
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof ApiError
          ? error.message
          : "Unable to send your request right now. Please try again.",
    }
  }
}
