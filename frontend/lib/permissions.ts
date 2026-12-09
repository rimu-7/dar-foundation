export const APP_ROLES = ["super_admin", "supervisor", "employee"] as const
export type AppRole = (typeof APP_ROLES)[number]

export function isAppRole(value: unknown): value is AppRole {
  return (
    typeof value === "string" &&
    (APP_ROLES as readonly string[]).includes(value)
  )
}

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  supervisor: "Supervisor",
  employee: "Employee",
}

export function isStaffRole(role: string): boolean {
  return role === "supervisor" || role === "employee"
}
