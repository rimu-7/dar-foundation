import { DEFAULT_EMPLOYEE_PASSWORD } from "@/lib/employee-email"
import type { ActionResult } from "@/lib/types/action-result"
import { z } from "zod"
import { mutate } from "./mutate"

const initialPasswordChangeSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Enter your current temporary password."),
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
  input: z.infer<typeof initialPasswordChangeSchema>
): Promise<ActionResult> {
  const parsed = initialPasswordChangeSchema.safeParse(input)
  if (!parsed.success)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form values.",
    }
  input = parsed.data
  return mutate("/auth/change-password", "POST", input)
}
