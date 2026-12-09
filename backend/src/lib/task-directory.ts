import { and, eq, ilike, or } from "drizzle-orm"
import { employeeProfiles, user, departments } from "../db/index.js"
import type { Context } from "hono"
import type { AppBindings } from "../middleware/auth.js"
import { requestDb } from "../middleware/idempotency.js"
export async function taskRecipients(
  c: Context<AppBindings>,
  page: number,
  search: string
) {
  const db = requestDb(c),
    session = c.get("sessionContext")!,
    role = session.user.role
  if (role === "employee")
    return { items: [], pagination: { page, pageSize: 100, hasMore: false } }
  const rows = await db
    .select({
      id: employeeProfiles.id,
      employeeCode: employeeProfiles.employeeCode,
      name: user.name,
      email: user.email,
      phone: employeeProfiles.phone,
      image: user.image,
      jobTitle: employeeProfiles.jobTitle,
      departmentCode: departments.code,
      role: user.role,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .innerJoin(departments, eq(employeeProfiles.departmentId, departments.id))
    .where(
      and(
        eq(employeeProfiles.isActive, true),
        eq(user.banned, false),
        eq(user.role, role === "super_admin" ? "supervisor" : "employee"),
        role === "supervisor"
          ? eq(employeeProfiles.supervisorId, session.user.id)
          : undefined,
        search
          ? or(
              ilike(user.name, "%" + search + "%"),
              ilike(employeeProfiles.employeeCode, "%" + search + "%"),
              ilike(employeeProfiles.jobTitle, "%" + search + "%")
            )
          : undefined
      )
    )
    .orderBy(user.name, employeeProfiles.id)
    .limit(101)
    .offset((page - 1) * 100)
  return {
    items: rows.slice(0, 100),
    pagination: { page, pageSize: 100, hasMore: rows.length > 100 },
  }
}
