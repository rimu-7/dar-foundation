import { createAccessControl } from "better-auth/plugins/access"
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access"

export const AUTH_COOKIE_PREFIX = "dar_auth"
export const APP_ROLES = ["super_admin", "supervisor", "employee"] as const
export type AppRole = (typeof APP_ROLES)[number]
export const STAFF_ROLES = ["supervisor", "employee"] as const

export const statement = {
  ...defaultStatements,
  department: ["create", "read", "update", "delete"],
  shift: ["create", "read", "update", "assign", "delete"],
  employee: ["create", "read", "read-team", "update", "deactivate", "delete"],
  attendance: ["check-in", "check-out", "read-own", "read-team", "read-all"],
  dailyReport: ["submit", "read-own", "read-team", "read-all"],
  performance: ["grade", "read-own", "read-team", "read-all"],
  analytics: ["export-team", "export-all"],
  task: ["send-supervisor", "send-team", "read-own", "update-own"],
  leave: ["request", "read-own", "read-team", "read-all", "review"],
} as const

export const ac = createAccessControl(statement)

export const roles = {
  super_admin: ac.newRole({
    ...adminAc.statements,
    department: ["create", "read", "update", "delete"],
    shift: ["create", "read", "update", "assign", "delete"],
    employee: ["create", "read", "read-team", "update", "deactivate", "delete"],
    attendance: ["read-all"],
    dailyReport: ["read-all"],
    performance: ["grade", "read-own", "read-team", "read-all"],
    analytics: ["export-team", "export-all"],
    task: ["send-supervisor", "send-team", "read-own"],
    leave: ["read-all", "review"],
  }),
  supervisor: ac.newRole({
    user: ["list", "get"],
    session: ["list"],
    department: ["read"],
    shift: ["read"],
    employee: ["read", "read-team"],
    attendance: ["check-in", "check-out", "read-own", "read-team", "read-all"],
    dailyReport: ["submit", "read-own", "read-team", "read-all"],
    performance: ["grade", "read-own", "read-team", "read-all"],
    analytics: ["export-team", "export-all"],
    task: ["send-team", "read-own", "update-own"],
    leave: ["request", "read-own", "read-team", "review"],
  }),
  employee: ac.newRole({
    user: [],
    session: [],
    department: ["read"],
    shift: ["read"],
    employee: [],
    attendance: ["check-in", "check-out", "read-own"],
    dailyReport: ["submit", "read-own"],
    performance: ["read-own"],
    analytics: [],
    task: ["read-own", "update-own"],
    leave: ["request", "read-own"],
  }),
}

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
