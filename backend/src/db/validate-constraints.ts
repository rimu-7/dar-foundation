import { sql } from "drizzle-orm"
import { db, pgClient } from "./index.js"
const constraints = {
  employee_profiles: "employee_hire_date_valid",
  attendance_records: "attendance_date_valid",
  daily_reports: "report_date_valid",
  performance_grades: "grade_date_valid",
  leave_requests: "leave_date_range_valid",
  task_assignments: "task_due_date_valid",
}
try {
  for (const [table, constraint] of Object.entries(constraints)) {
    await db.execute(
      sql`ALTER TABLE ${sql.identifier(table)} VALIDATE CONSTRAINT ${sql.identifier(constraint)}`
    )
    console.log(`[validate] ${table}: ${constraint} passed`)
  }
} catch (error) {
  console.error(
    "[validate] Existing data needs review before constraints can be validated.",
    error instanceof Error ? error.message : "Validation failed"
  )
  process.exitCode = 1
} finally {
  await pgClient.end({ timeout: 5 })
}
