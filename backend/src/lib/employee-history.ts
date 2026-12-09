import { eq, inArray } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import {
  employeeProfiles,
  departments,
  user,
  shifts,
  type EmployeeHistorySnapshot,
  type DatabaseTransaction,
} from "../db/index.js"
export async function loadEmployeeSnapshots(
  tx: DatabaseTransaction,
  ids: string[]
) {
  if (!ids.length) return new Map<string, EmployeeHistorySnapshot>()
  const supervisor = alias(user, "history_supervisor")
  const rows = await tx
    .select({
      id: employeeProfiles.id,
      name: user.name,
      employeeCode: employeeProfiles.employeeCode,
      departmentName: departments.name,
      supervisorName: supervisor.name,
      supervisorId: employeeProfiles.supervisorId,
      requiredDailyMinutes: shifts.requiredDailyMinutes,
      shiftStartTime: shifts.startTime,
      shiftEndTime: shifts.endTime,
      role: user.role,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(user.id, employeeProfiles.id))
    .innerJoin(departments, eq(departments.id, employeeProfiles.departmentId))
    .leftJoin(shifts, eq(shifts.id, employeeProfiles.shiftId))
    .leftJoin(supervisor, eq(supervisor.id, employeeProfiles.supervisorId))
    .where(inArray(employeeProfiles.id, ids))
  return new Map(
    rows.map((row) => [
      row.id,
      {
        ...row,
        supervisorName: row.supervisorName ?? "—",
        requiredDailyMinutes: row.requiredDailyMinutes ?? 480,
        origin: "captured" as const,
      },
    ])
  )
}
