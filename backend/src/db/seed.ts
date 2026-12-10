import "dotenv/config"
import { createId } from "../lib/id.js"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import {
  account,
  db,
  departments,
  employeeProfiles,
  pgClient,
  portalSettings,
  shifts,
  user,
} from "./index.js"
import { invalidateCacheTags } from "../lib/cache.js"
import { getRedis } from "../lib/redis.js"
import { getEatDateString } from "../lib/timezone.js"

const IDS = {
  deptGeneralOps: "dept-gen-ops-001",
  deptFieldRelief: "dept-field-relief-002",
  shiftStandard: "shift-standard-001",
  shiftFlexible: "shift-flexible-002",
} as const

async function upsertStaffAccount(input: {
  id?: string
  name: string
  email: string
  role: "super_admin" | "supervisor" | "employee"
  password: string
  employeeCode: string
  departmentId: string
  supervisorId?: string | null
  shiftId: string
  jobTitle: string
  phone?: string
  hireDate: string
}): Promise<string> {
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.email))
    .limit(1)

  // Existing credentials, roles, bans and profiles are never rewritten by seeding.
  if (existing[0]) return existing[0].id
  const passwordHash = await hashPassword(input.password)

  const staffId = input.id ?? createId()
  await db.insert(user).values({
    id: staffId,
    name: input.name,
    email: input.email,
    emailVerified: true,
    role: input.role,
    mustChangePassword: false,
    banned: false,
  })
  await db.insert(account).values({
    id: createId(),
    accountId: staffId,
    providerId: "credential",
    userId: staffId,
    password: passwordHash,
  })
  await db.insert(employeeProfiles).values({
    id: staffId,
    employeeCode: input.employeeCode,
    departmentId: input.departmentId,
    supervisorId: input.supervisorId ?? null,
    shiftId: input.shiftId,
    jobTitle: input.jobTitle,
    phone: input.phone ?? "",
    hireDate: input.hireDate,
    isActive: true,
  })
  return staffId
}

async function seed() {
  if (
    process.env.DEPLOYMENT_MODE === "production" ||
    process.env.NODE_ENV === "production"
  )
    throw new Error(
      "Development seeding is disabled in production; use db:bootstrap."
    )
  const adminPassword = process.env.SEED_ADMIN_PASSWORD
  const staffPassword = process.env.SEED_STAFF_PASSWORD
  if (!adminPassword || adminPassword.length < 12)
    throw new Error(
      "Set SEED_ADMIN_PASSWORD to a unique value of at least 12 characters."
    )
  if (!staffPassword || staffPassword.length < 12)
    throw new Error(
      "Set SEED_STAFF_PASSWORD to a unique value of at least 12 characters."
    )
  const todayEat = getEatDateString()

  console.log("1) Seeding PostgreSQL departments...")
  await db
    .insert(departments)
    .values([
      {
        id: IDS.deptGeneralOps,
        name: "General Operations",
        code: "GEN-OPS",
        description:
          "Primary operations unit for Dar Charity Foundation (Tanzania).",
        isActive: true,
      },
      {
        id: IDS.deptFieldRelief,
        name: "Field Relief & Outreach",
        code: "FIELD-RELIEF",
        description:
          "Community outreach, supply distribution, and field teams.",
        isActive: true,
      },
    ])
    .onConflictDoUpdate({
      target: departments.id,
      set: { isActive: true },
    })

  console.log("2) Seeding PostgreSQL shifts...")
  await db
    .insert(shifts)
    .values([
      {
        id: IDS.shiftStandard,
        name: "Standard Office Shift",
        startTime: "08:00",
        endTime: "17:00",
        gracePeriodMinutes: 15,
        isFlexible: false,
        requiredDailyMinutes: 480,
        workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        isActive: true,
      },
      {
        id: IDS.shiftFlexible,
        name: "Flexible Field Schedule",
        startTime: "08:00",
        endTime: "17:00",
        gracePeriodMinutes: 0,
        isFlexible: true,
        requiredDailyMinutes: 480,
        workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        isActive: true,
      },
    ])
    .onConflictDoUpdate({
      target: shifts.id,
      set: { isActive: true },
    })

  console.log("3) Seeding PostgreSQL core staff accounts...")
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim() || "admin@habib.dev"

  await upsertStaffAccount({
    id: "dcf-0001",
    name: "Super Administrator",
    email: adminEmail,
    role: "super_admin",
    password: adminPassword,
    employeeCode: "DCF-0001",
    departmentId: IDS.deptGeneralOps,
    shiftId: IDS.shiftStandard,
    jobTitle: "System Administrator",
    phone: "+255711000001",
    hireDate: todayEat,
  })

  const supervisorProfileId = await upsertStaffAccount({
    id: "dcf-0002",
    name: "Nadia Karim",
    email: "supervisor@habib.dev",
    role: "supervisor",
    password: staffPassword,
    employeeCode: "DCF-0002",
    departmentId: IDS.deptFieldRelief,
    shiftId: IDS.shiftStandard,
    jobTitle: "Field Team Supervisor",
    phone: "+255711000002",
    hireDate: todayEat,
  })

  await upsertStaffAccount({
    id: "dcf-0003",
    name: "Amina Juma",
    email: "amina@darcharityfoundation.com.de",
    role: "employee",
    password: staffPassword,
    employeeCode: "DCF-0003",
    departmentId: IDS.deptFieldRelief,
    supervisorId: supervisorProfileId,
    shiftId: IDS.shiftFlexible,
    jobTitle: "Community Outreach Officer",
    phone: "+255711000003",
    hireDate: todayEat,
  })

  console.log("4) Seeding portal settings...")
  await db
    .insert(portalSettings)
    .values({
      id: "global",
      rankingsPublished: false,
    })
    .onConflictDoNothing()

  await invalidateCacheTags(
    "employees",
    "departments",
    "shifts",
    "attendance",
    "reports",
    "grades",
    "audit",
    "settings",
    "notifications",
    "rankings",
    "tasks",
    "leave"
  )

  console.log("PostgreSQL bootstrap complete.")
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err)
    process.exitCode = 1
  })
  .finally(async () => {
    await Promise.allSettled([pgClient.end({ timeout: 5 }), getRedis().quit()])
  })
