if (
  process.env.DEPLOYMENT_MODE === "production" ||
  process.env.NODE_ENV === "production"
) {
  throw new Error("Demo seeding is disabled in production.")
}
import "dotenv/config"
import { createId } from "../lib/id.js"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import {
  account,
  attendanceRecords,
  auditLogs,
  dailyReports,
  db,
  departments,
  employeeProfiles,
  leaveRequests,
  notifications,
  performanceGrades,
  pgClient,
  portalSettings,
  shifts,
  taskAssignments,
  user,
} from "./index.js"
import { getPreviousPeriodKey } from "../lib/automation-server.js"
import { invalidateCacheTags } from "../lib/cache.js"
import { saveMonthlyRankingArchiveSnapshot } from "../lib/ranking-archive-server.js"
import { getRedis } from "../lib/redis.js"
import {
  addDaysToDateString,
  computeLetterGrade,
  getEatDateString,
} from "../lib/timezone.js"

function eatTs(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00+03:00`)
}

const DEPT_IDS = {
  genOps: "dept-gen-ops-001",
  fieldRelief: "dept-field-relief-002",
  health: "dept-health-003",
  wash: "dept-wash-004",
  education: "dept-edu-005",
  emergencyArchived: "dept-emergency-006",
} as const

const SHIFT_IDS = {
  standard: "shift-standard-001",
  flexible: "shift-flexible-002",
  clinic: "shift-clinic-003",
  earlyLogistics: "shift-early-004",
} as const

interface DemoStaffInput {
  id: string
  code: string
  name: string
  email: string
  role: "super_admin" | "supervisor" | "employee"
  departmentId: string
  supervisorId: string | null
  shiftId: string
  jobTitle: string
  phone: string
  isActive?: boolean
  perfTier: "top" | "high" | "solid" | "developing"
  gps: { lat: string; lng: string; area: string }
}

const DEMO_STAFF: DemoStaffInput[] = [
  {
    id: "dcf-0001",
    code: "DCF-0001",
    name: "Super Administrator",
    email: "admin@habib.dev",
    role: "super_admin",
    departmentId: DEPT_IDS.genOps,
    supervisorId: null,
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Executive Operations Director",
    phone: "+255711000001",
    perfTier: "top",
    gps: {
      lat: "-6.7923540",
      lng: "39.2083280",
      area: "Upanga HQ, Dar es Salaam",
    },
  },
  {
    id: "dcf-0002",
    code: "DCF-0002",
    name: "Nadia Karim",
    email: "supervisor@habib.dev",
    role: "supervisor",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: null,
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Field Operations Supervisor",
    phone: "+255711000002",
    perfTier: "top",
    gps: {
      lat: "-6.7745120",
      lng: "39.2238410",
      area: "Kinondoni Hub, Dar es Salaam",
    },
  },
  {
    id: "dcf-0004",
    code: "DCF-0004",
    name: "Hassan Mwangi",
    email: "hassan.supervisor@darcharityfoundation.com.de",
    role: "supervisor",
    departmentId: DEPT_IDS.health,
    supervisorId: null,
    shiftId: SHIFT_IDS.clinic,
    jobTitle: "Health & WASH Program Supervisor",
    phone: "+255711000004",
    perfTier: "top",
    gps: {
      lat: "-6.8160840",
      lng: "39.2803580",
      area: "Ilala Clinic, Dar es Salaam",
    },
  },
  {
    id: "dcf-0013",
    code: "DCF-0013",
    name: "Grace Mbwambo",
    email: "grace.supervisor@darcharityfoundation.com.de",
    role: "supervisor",
    departmentId: DEPT_IDS.education,
    supervisorId: null,
    shiftId: SHIFT_IDS.earlyLogistics,
    jobTitle: "Youth Education & Logistics Lead",
    phone: "+255711000013",
    perfTier: "high",
    gps: {
      lat: "-6.7881200",
      lng: "39.2610500",
      area: "Msasani Learning Center",
    },
  },
  {
    id: "dcf-0003",
    code: "DCF-0003",
    name: "Amina Juma",
    email: "amina@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.flexible,
    jobTitle: "Senior Community Outreach Officer",
    phone: "+255711000003",
    perfTier: "top",
    gps: {
      lat: "-6.7791200",
      lng: "39.2412000",
      area: "Mwananyamala, Dar es Salaam",
    },
  },
  {
    id: "dcf-0005",
    code: "DCF-0005",
    name: "Baraka Mushi",
    email: "baraka@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Field Relief Coordinator",
    phone: "+255712100005",
    perfTier: "high",
    gps: {
      lat: "-6.8542100",
      lng: "39.2591400",
      area: "Temeke Hub, Dar es Salaam",
    },
  },
  {
    id: "dcf-0006",
    code: "DCF-0006",
    name: "Fatuma Said",
    email: "fatuma@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.flexible,
    jobTitle: "Beneficiary Caseworker",
    phone: "+255712100006",
    perfTier: "solid",
    gps: {
      lat: "-6.8211200",
      lng: "39.2720900",
      area: "Kariakoo Center, Dar es Salaam",
    },
  },
  {
    id: "dcf-0007",
    code: "DCF-0007",
    name: "Juma Omari",
    email: "juma@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.earlyLogistics,
    jobTitle: "Supply & Logistics Officer",
    phone: "+255712100007",
    perfTier: "developing",
    gps: {
      lat: "-6.8321400",
      lng: "39.2428500",
      area: "Buguruni Depot, Dar es Salaam",
    },
  },
  {
    id: "dcf-0008",
    code: "DCF-0008",
    name: "Neema Lucas",
    email: "neema@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.health,
    supervisorId: "dcf-0004",
    shiftId: SHIFT_IDS.clinic,
    jobTitle: "Community Health Nurse",
    phone: "+255712100008",
    perfTier: "top",
    gps: { lat: "-6.8095400", lng: "39.2391200", area: "Magomeni Health Post" },
  },
  {
    id: "dcf-0009",
    code: "DCF-0009",
    name: "Ramadhani Ally",
    email: "ramadhani@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.wash,
    supervisorId: "dcf-0004",
    shiftId: SHIFT_IDS.standard,
    jobTitle: "WASH Civil Technician",
    phone: "+255712100009",
    perfTier: "high",
    gps: { lat: "-6.7510300", lng: "39.2110500", area: "Kawe Water Station" },
  },
  {
    id: "dcf-0010",
    code: "DCF-0010",
    name: "Zainab Bakari",
    email: "zainab@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.health,
    supervisorId: "dcf-0004",
    shiftId: SHIFT_IDS.clinic,
    jobTitle: "Nutrition Program Assistant",
    phone: "+255712100010",
    perfTier: "solid",
    gps: { lat: "-6.7824000", lng: "39.2054100", area: "Sinza Clinic Annex" },
  },
  {
    id: "dcf-0011",
    code: "DCF-0011",
    name: "Musa Kimaro",
    email: "musa@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.wash,
    supervisorId: "dcf-0004",
    shiftId: SHIFT_IDS.flexible,
    jobTitle: "Water Quality Inspector",
    phone: "+255712100011",
    perfTier: "developing",
    gps: { lat: "-6.7341100", lng: "39.1743200", area: "Mbezi Beach Station" },
  },
  {
    id: "dcf-0012",
    code: "DCF-0012",
    name: "Salma Rashid",
    email: "salma@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.genOps,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Donor & Grant Reporting Associate",
    phone: "+255712100012",
    perfTier: "high",
    gps: {
      lat: "-6.7988000",
      lng: "39.2799000",
      area: "Upanga Annex, Dar es Salaam",
    },
  },
  {
    id: "dcf-0014",
    code: "DCF-0014",
    name: "Bakari Athumani",
    email: "bakari@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.education,
    supervisorId: "dcf-0013",
    shiftId: SHIFT_IDS.earlyLogistics,
    jobTitle: "Youth Literacy Mentor",
    phone: "+255712100014",
    perfTier: "solid",
    gps: {
      lat: "-6.7634200",
      lng: "39.2489100",
      area: "Mikocheni Youth Library",
    },
  },
  {
    id: "dcf-0015",
    code: "DCF-0015",
    name: "Rehema Kilonzo",
    email: "rehema@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.education,
    supervisorId: "dcf-0013",
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Scholarship Outreach Officer",
    phone: "+255712100015",
    perfTier: "high",
    gps: { lat: "-6.8012300", lng: "39.2865000", area: "Kigamboni Ferry Post" },
  },
  {
    id: "dcf-0016",
    code: "DCF-0016",
    name: "Halima Shabani",
    email: "halima@darcharityfoundation.com.de",
    role: "employee",
    departmentId: DEPT_IDS.fieldRelief,
    supervisorId: "dcf-0002",
    shiftId: SHIFT_IDS.standard,
    jobTitle: "Former Warehouse Clerk",
    phone: "+255712100016",
    isActive: false,
    perfTier: "developing",
    gps: {
      lat: "-6.8321400",
      lng: "39.2428500",
      area: "Buguruni Depot, Dar es Salaam",
    },
  },
]

function buildTierScores(
  tier: DemoStaffInput["perfTier"],
  isLate: boolean,
  dayIndex: number
) {
  const jitter = dayIndex % 2 === 0 ? 1 : 0
  if (tier === "top") {
    return {
      taskCompletionScore: 39 - jitter,
      workQualityScore: 24,
      timelyReportingScore: isLate ? 13 : 15,
      productivityScore: 10,
      disciplineTeamworkScore: isLate ? 8 : 10,
    }
  }
  if (tier === "high") {
    return {
      taskCompletionScore: 36 - jitter,
      workQualityScore: 22,
      timelyReportingScore: isLate ? 12 : 14,
      productivityScore: 9,
      disciplineTeamworkScore: isLate ? 7 : 9,
    }
  }
  if (tier === "solid") {
    return {
      taskCompletionScore: 32 + jitter,
      workQualityScore: 19,
      timelyReportingScore: isLate ? 11 : 13,
      productivityScore: 8,
      disciplineTeamworkScore: isLate ? 7 : 8,
    }
  }
  return {
    taskCompletionScore: 27 + jitter,
    workQualityScore: 16,
    timelyReportingScore: isLate ? 9 : 11,
    productivityScore: 7,
    disciplineTeamworkScore: isLate ? 6 : 7,
  }
}

async function upsertDemoStaff(
  staff: DemoStaffInput,
  passwordHash: string,
  hireDate: string
): Promise<string> {
  const active = staff.isActive ?? true
  const existingUsers = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, staff.email))
    .limit(1)

  if (existingUsers[0]) {
    const id = existingUsers[0].id
    await db
      .update(user)
      .set({
        name: staff.name,
        role: staff.role,
        banned: !active,
        banReason: active ? null : "Contract completed",
        emailVerified: true,
        mustChangePassword: false,
      })
      .where(eq(user.id, id))

    await db
      .update(account)
      .set({ password: passwordHash })
      .where(eq(account.userId, id))

    const existingProfiles = await db
      .select({ id: employeeProfiles.id })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.id, id))
      .limit(1)

    if (!existingProfiles[0]) {
      await db.insert(employeeProfiles).values({
        id,
        employeeCode: staff.code,
        departmentId: staff.departmentId,
        supervisorId: staff.supervisorId,
        shiftId: staff.shiftId,
        jobTitle: staff.jobTitle,
        phone: staff.phone,
        hireDate,
        isActive: active,
      })
    } else {
      await db
        .update(employeeProfiles)
        .set({
          departmentId: staff.departmentId,
          supervisorId: staff.supervisorId,
          shiftId: staff.shiftId,
          jobTitle: staff.jobTitle,
          phone: staff.phone,
          isActive: active,
        })
        .where(eq(employeeProfiles.id, id))
    }
    return id
  }

  await db.insert(user).values({
    id: staff.id,
    name: staff.name,
    email: staff.email,
    emailVerified: true,
    role: staff.role,
    mustChangePassword: false,
    banned: !active,
    banReason: active ? null : "Contract completed",
  })
  await db.insert(account).values({
    id: createId(),
    accountId: staff.id,
    providerId: "credential",
    userId: staff.id,
    password: passwordHash,
  })
  await db.insert(employeeProfiles).values({
    id: staff.id,
    employeeCode: staff.code,
    departmentId: staff.departmentId,
    supervisorId: staff.supervisorId,
    shiftId: staff.shiftId,
    jobTitle: staff.jobTitle,
    phone: staff.phone,
    hireDate,
    isActive: active,
  })

  return staff.id
}

async function seedDemo() {
  const demoPassword = process.env.SEED_DEMO_PASSWORD
  if (!demoPassword || demoPassword.length < 12)
    throw new Error(
      "Set SEED_DEMO_PASSWORD to a unique value of at least 12 characters."
    )
  const todayEat = getEatDateString()
  const hireDate = addDaysToDateString(todayEat, -120)
  const passwordHash = await hashPassword(demoPassword)

  console.log(
    "[seed-demo] 1) Upserting 6 departments (5 active + 1 archived)..."
  )
  await db
    .insert(departments)
    .values([
      {
        id: DEPT_IDS.genOps,
        name: "General Operations",
        code: "GEN-OPS",
        description:
          "Executive governance, donor reporting, and HQ administration.",
        isActive: true,
      },
      {
        id: DEPT_IDS.fieldRelief,
        name: "Field Relief & Outreach",
        code: "FIELD-RELIEF",
        description:
          "Household aid, food kits, and beneficiary outreach across Dar es Salaam.",
        isActive: true,
      },
      {
        id: DEPT_IDS.health,
        name: "Community Health & Clinic",
        code: "HEALTH",
        description:
          "Mobile medical clinics, maternal care, and nutrition support.",
        isActive: true,
      },
      {
        id: DEPT_IDS.wash,
        name: "Water & Sanitation (WASH)",
        code: "WASH",
        description:
          "Clean water boreholes, filtration stations, and hygiene education.",
        isActive: true,
      },
      {
        id: DEPT_IDS.education,
        name: "Youth Education & Scholarships",
        code: "EDU-YOUTH",
        description:
          "Community tutoring hubs, school kits, and mentorship programs.",
        isActive: true,
      },
      {
        id: DEPT_IDS.emergencyArchived,
        name: "Emergency Flood Response (2025)",
        code: "EMERG-25",
        description:
          "Seasonal coastal flood response unit (archived after completion).",
        isActive: false,
      },
    ])
    .onConflictDoUpdate({
      target: departments.id,
      set: {
        name: departments.name,
        description: departments.description,
      },
    })

  console.log("[seed-demo] 2) Upserting 4 shifts...")
  await db
    .insert(shifts)
    .values([
      {
        id: SHIFT_IDS.standard,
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
        id: SHIFT_IDS.flexible,
        name: "Flexible Field Schedule",
        startTime: "08:00",
        endTime: "17:00",
        gracePeriodMinutes: 0,
        isFlexible: true,
        requiredDailyMinutes: 480,
        workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        isActive: true,
      },
      {
        id: SHIFT_IDS.clinic,
        name: "Clinic Field Rotation",
        startTime: "09:00",
        endTime: "18:00",
        gracePeriodMinutes: 15,
        isFlexible: false,
        requiredDailyMinutes: 480,
        workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        isActive: true,
      },
      {
        id: SHIFT_IDS.earlyLogistics,
        name: "Early Logistics & Dispatch",
        startTime: "07:00",
        endTime: "15:30",
        gracePeriodMinutes: 10,
        isFlexible: false,
        requiredDailyMinutes: 480,
        workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        isActive: true,
      },
    ])
    .onConflictDoNothing()

  console.log(
    "[seed-demo] 3) Upserting 16 staff accounts (1 Admin, 3 Supervisors, 12 Employees)..."
  )
  const resolvedStaff = new Map<string, string>()
  for (const s of DEMO_STAFF) {
    const id = await upsertDemoStaff(s, passwordHash, hireDate)
    resolvedStaff.set(s.email, id)
  }

  console.log(
    "[seed-demo] 4) Seeding 12 days of historical attendance, reports & performance grades..."
  )
  const prevMonthKey = getPreviousPeriodKey(todayEat)
  const twoMonthsAgoKey = getPreviousPeriodKey(`${prevMonthKey}-15`)

  const sampleDates = [
    `${twoMonthsAgoKey}-10`,
    `${twoMonthsAgoKey}-18`,
    `${twoMonthsAgoKey}-25`,
    `${prevMonthKey}-05`,
    `${prevMonthKey}-12`,
    `${prevMonthKey}-19`,
    `${prevMonthKey}-26`,
    addDaysToDateString(todayEat, -5),
    addDaysToDateString(todayEat, -4),
    addDaysToDateString(todayEat, -3),
    addDaysToDateString(todayEat, -2),
    addDaysToDateString(todayEat, -1),
  ]

  const activeWorkers = DEMO_STAFF.filter(
    (s) => s.role !== "super_admin" && s.isActive !== false
  )

  for (let dIdx = 0; dIdx < sampleDates.length; dIdx++) {
    const dateStr = sampleDates[dIdx]!
    for (let i = 0; i < activeWorkers.length; i++) {
      const w = activeWorkers[i]!
      const empId = resolvedStaff.get(w.email)!
      const supId = w.supervisorId ?? resolvedStaff.get("admin@habib.dev")!

      // Realistic occasional absence on developing tier (every 6th slot)
      if (w.perfTier === "developing" && (dIdx + i) % 6 === 5) {
        continue
      }

      const isLate =
        w.perfTier === "developing"
          ? (i + dIdx) % 2 === 0
          : w.perfTier === "solid" && (i + dIdx) % 3 === 1
      const isManualCheckIn = (i + dIdx) % 5 === 4
      const checkInHHmm = isLate ? "08:34" : "07:52"
      const checkOutHHmm = w.perfTier === "top" ? "17:15" : "17:04"
      const lateMinutes = isLate ? 34 : 0
      const workedMinutes = isLate ? 510 : 563

      const attId = `demo-att-${w.code}-${dateStr}`
      await db
        .insert(attendanceRecords)
        .values({
          id: attId,
          employeeId: empId,
          shiftId: w.shiftId,
          attendanceDate: dateStr,
          checkInAt: eatTs(dateStr, checkInHHmm),
          checkOutAt: eatTs(dateStr, checkOutHHmm),
          status: isLate ? "late" : "present",
          lateMinutes,
          workedMinutes,
          checkInLat: isManualCheckIn ? null : w.gps.lat,
          checkInLng: isManualCheckIn ? null : w.gps.lng,
          checkInAccuracy: isManualCheckIn ? null : 16,
          checkInLocationMode: isManualCheckIn ? "manual" : "gps",
          checkInManualLocation: w.gps.area,
          checkOutLat: isManualCheckIn ? null : w.gps.lat,
          checkOutLng: isManualCheckIn ? null : w.gps.lng,
          checkOutLocationMode: isManualCheckIn ? "manual" : "gps",
          checkOutManualLocation: w.gps.area,
          notes: isManualCheckIn
            ? "Low rural mobile signal; logged site manually."
            : null,
        })
        .onConflictDoNothing()

      const repId = `demo-rep-${w.code}-${dateStr}`
      await db
        .insert(dailyReports)
        .values({
          id: repId,
          employeeId: empId,
          attendanceId: attId,
          reportDate: dateStr,
          plannedActivities: `Lead ${w.jobTitle} activities, household check-ins, and beneficiary logs at ${w.gps.area}.`,
          morningWorkLocation: w.gps.area,
          morningSubmittedAt: eatTs(dateStr, "08:25"),
          completedActivities: `Completed scheduled community outreach rounds and verified supply handoffs at ${w.gps.area}.`,
          pendingActivities:
            "Follow up on pending household verifications tomorrow morning.",
          challengesAndComments: isLate
            ? "Morning commuter congestion delayed arrival."
            : null,
          eveningSubmittedAt: eatTs(dateStr, "16:48"),
          attachmentUrls: [],
          status: "graded",
        })
        .onConflictDoNothing()

      const scores = buildTierScores(w.perfTier, isLate, dIdx)
      const totalScore =
        scores.taskCompletionScore +
        scores.workQualityScore +
        scores.timelyReportingScore +
        scores.productivityScore +
        scores.disciplineTeamworkScore
      const letterGrade = computeLetterGrade(totalScore)

      await db
        .insert(performanceGrades)
        .values({
          id: `demo-grd-${w.code}-${dateStr}`,
          employeeId: empId,
          evaluatorId: supId,
          dailyReportId: repId,
          evaluationDate: dateStr,
          ...scores,
          totalScore,
          letterGrade,
          isAutoCalculated: (i + dIdx) % 2 === 1,
          remarks: `Verified field deliverable log for ${dateStr}.`,
        })
        .onConflictDoNothing()
    }
  }

  console.log("[seed-demo] 5) Seeding versatile TODAY activity states...")
  // Keep Amina (dcf-0003) NOT checked in today so users can test fresh Check-In -> Morning -> Evening -> Check-Out!
  // DCF-0005 (Baraka): Checked in AND checked out + evening report completed (awaiting grading)
  // DCF-0006 (Fatuma): Checked in late + morning plan submitted
  // DCF-0007 (Juma): Checked in manually (no GPS) + morning plan submitted
  // DCF-0008 (Neema): Checked in on time + morning + evening report completed (awaiting grading)
  // DCF-0009 (Ramadhani): Checked in on time + morning plan submitted
  // DCF-0014 (Bakari): Checked in on time (still working, no morning plan yet)
  // DCF-0015 (Rehema): On approved leave covering TODAY!
  const todayConfigs: Array<{
    code: string
    checkInHHmm: string
    checkOutHHmm?: string
    lateMinutes: number
    status: "present" | "late"
    mode: "gps" | "manual"
    morningReport: boolean
    eveningReport: boolean
  }> = [
    {
      code: "DCF-0005",
      checkInHHmm: "07:50",
      checkOutHHmm: "16:55",
      lateMinutes: 0,
      status: "present",
      mode: "gps",
      morningReport: true,
      eveningReport: true,
    },
    {
      code: "DCF-0006",
      checkInHHmm: "08:28",
      lateMinutes: 28,
      status: "late",
      mode: "gps",
      morningReport: true,
      eveningReport: false,
    },
    {
      code: "DCF-0007",
      checkInHHmm: "07:05",
      lateMinutes: 0,
      status: "present",
      mode: "manual",
      morningReport: true,
      eveningReport: false,
    },
    {
      code: "DCF-0008",
      checkInHHmm: "08:52",
      lateMinutes: 0,
      status: "present",
      mode: "gps",
      morningReport: true,
      eveningReport: true,
    },
    {
      code: "DCF-0009",
      checkInHHmm: "07:58",
      lateMinutes: 0,
      status: "present",
      mode: "gps",
      morningReport: true,
      eveningReport: false,
    },
    {
      code: "DCF-0014",
      checkInHHmm: "06:55",
      lateMinutes: 0,
      status: "present",
      mode: "gps",
      morningReport: false,
      eveningReport: false,
    },
  ]

  for (const cfg of todayConfigs) {
    const w = DEMO_STAFF.find((s) => s.code === cfg.code)!
    const attId = `demo-att-${w.code}-${todayEat}`
    const workedMinutes = cfg.checkOutHHmm ? 545 : 0

    await db
      .insert(attendanceRecords)
      .values({
        id: attId,
        employeeId: w.id,
        shiftId: w.shiftId,
        attendanceDate: todayEat,
        checkInAt: eatTs(todayEat, cfg.checkInHHmm),
        checkOutAt: cfg.checkOutHHmm ? eatTs(todayEat, cfg.checkOutHHmm) : null,
        status: cfg.status,
        lateMinutes: cfg.lateMinutes,
        workedMinutes,
        checkInLat: cfg.mode === "gps" ? w.gps.lat : null,
        checkInLng: cfg.mode === "gps" ? w.gps.lng : null,
        checkInAccuracy: cfg.mode === "gps" ? 14 : null,
        checkInLocationMode: cfg.mode,
        checkInManualLocation: w.gps.area,
        checkOutLat: cfg.checkOutHHmm && cfg.mode === "gps" ? w.gps.lat : null,
        checkOutLng: cfg.checkOutHHmm && cfg.mode === "gps" ? w.gps.lng : null,
        checkOutLocationMode: cfg.checkOutHHmm ? cfg.mode : null,
        checkOutManualLocation: cfg.checkOutHHmm ? w.gps.area : null,
        notes: cfg.mode === "manual" ? "Warehouse indoor check-in." : null,
      })
      .onConflictDoNothing()

    if (cfg.morningReport) {
      await db
        .insert(dailyReports)
        .values({
          id: `demo-rep-${w.code}-${todayEat}`,
          employeeId: w.id,
          attendanceId: attId,
          reportDate: todayEat,
          plannedActivities: `Morning coordination, stock verification & household visits at ${w.gps.area}.`,
          morningWorkLocation: w.gps.area,
          morningSubmittedAt: eatTs(todayEat, "08:30"),
          completedActivities: cfg.eveningReport
            ? `Completed all scheduled beneficiary check-ins and logged handover sheets at ${w.gps.area}.`
            : null,
          pendingActivities: cfg.eveningReport
            ? "Archive physical receipts tomorrow morning."
            : null,
          eveningSubmittedAt: cfg.eveningReport
            ? eatTs(todayEat, "16:45")
            : null,
          attachmentUrls: [],
          status: cfg.eveningReport ? "completed" : "morning_submitted",
        })
        .onConflictDoNothing()
    }
  }

  console.log(
    "[seed-demo] 6) Locking 2 previous Hall of Fame monthly archives..."
  )
  for (const [key, note] of [
    [twoMonthsAgoKey, "Historical monthly snapshot — clean operational month."],
    [prevMonthKey, "Verified and locked monthly Hall of Fame archive."],
  ] as const) {
    await saveMonthlyRankingArchiveSnapshot({
      periodKey: key,
      generatedByUserId: "dcf-0001",
      generatedByName: "Super Administrator",
      notes: note,
      skipIfExists: false,
    })
  }

  console.log(
    "[seed-demo] 7) Seeding 7 realistic tasks across statuses & hierarchy..."
  )
  const parentTaskId = "demo-task-admin-001"
  await db
    .insert(taskAssignments)
    .values([
      {
        id: parentTaskId,
        parentTaskId: null,
        title: "Q4 Community Nutrition & Hygiene Kit Audit",
        contentMarkdown:
          "# Q4 Audit Directive\n\nCoordinate verification of hygiene kits across Kinondoni, Temeke & Buguruni hubs.\n\n## Checklist\n- Verify beneficiary sign-offs\n- Confirm depot stock totals",
        priority: "high",
        status: "delegated",
        dueDate: addDaysToDateString(todayEat, 3),
        senderId: "dcf-0001",
        recipientId: "dcf-0002",
        senderRole: "super_admin",
        recipientRole: "supervisor",
      },
      {
        id: "demo-task-emp-002",
        parentTaskId: parentTaskId,
        title: "Kinondoni Beneficiary Sign-Off Verification",
        contentMarkdown:
          "## Action Items\n- Visit 25 households in Mwananyamala\n- Confirm hygiene pack receipts",
        priority: "high",
        status: "in_progress",
        dueDate: addDaysToDateString(todayEat, 2),
        senderId: "dcf-0002",
        recipientId: "dcf-0003",
        senderRole: "supervisor",
        recipientRole: "employee",
      },
      {
        id: "demo-task-emp-003",
        parentTaskId: parentTaskId,
        title: "Temeke Hub Inventory Count",
        contentMarkdown:
          "Count remaining nutrition kits and submit summary in Evening Report.",
        priority: "normal",
        status: "completed",
        dueDate: todayEat,
        senderId: "dcf-0002",
        recipientId: "dcf-0005",
        senderRole: "supervisor",
        recipientRole: "employee",
        completionNote: "All 320 nutrition kits verified and tallied.",
        completedAt: eatTs(todayEat, "16:20"),
      },
      {
        id: "demo-task-emp-004",
        parentTaskId: parentTaskId,
        title: "Kariakoo Casework File Reconciliation",
        contentMarkdown: "- Cross-check 15 vulnerable household intake forms.",
        priority: "normal",
        status: "pending",
        dueDate: todayEat,
        senderId: "dcf-0002",
        recipientId: "dcf-0006",
        senderRole: "supervisor",
        recipientRole: "employee",
      },
      {
        id: "demo-task-admin-005",
        parentTaskId: null,
        title: "Cold-Chain Vaccine Fridge Audit (Ilala & Magomeni)",
        contentMarkdown:
          "# Urgent Medical Directive\nVerify backup solar battery health and temperature logs at Ilala & Magomeni clinics.",
        priority: "urgent",
        status: "in_progress",
        dueDate: addDaysToDateString(todayEat, 1),
        senderId: "dcf-0001",
        recipientId: "dcf-0004",
        senderRole: "super_admin",
        recipientRole: "supervisor",
      },
      {
        id: "demo-task-emp-006",
        parentTaskId: "demo-task-admin-005",
        title: "Magomeni Cold-Chain Thermometer Log",
        contentMarkdown:
          "- Inspect clinic fridge thermometer calibration\n- Submit readings before wrap-up",
        priority: "urgent",
        status: "pending",
        dueDate: addDaysToDateString(todayEat, -1),
        senderId: "dcf-0004",
        recipientId: "dcf-0008",
        senderRole: "supervisor",
        recipientRole: "employee",
      },
      {
        id: "demo-task-emp-007",
        parentTaskId: null,
        title: "Mikocheni Library Textbook Cataloging",
        contentMarkdown:
          "Organize newly donated primary school STEM workbooks.",
        priority: "high",
        status: "pending",
        dueDate: addDaysToDateString(todayEat, 4),
        senderId: "dcf-0013",
        recipientId: "dcf-0014",
        senderRole: "supervisor",
        recipientRole: "employee",
      },
    ])
    .onConflictDoNothing()

  console.log(
    "[seed-demo] 8) Seeding 5 versatile leave requests (pending, active today, future approved, rejected)..."
  )
  await db
    .insert(leaveRequests)
    .values([
      {
        id: "demo-leave-pending-001",
        employeeId: "dcf-0008",
        supervisorId: "dcf-0004",
        leaveType: "field_transit",
        startDate: addDaysToDateString(todayEat, 2),
        endDate: addDaysToDateString(todayEat, 3),
        totalDays: 2,
        reason: "Traveling to Bagamoyo rural clinic outreach camp.",
        attachmentUrls: [],
        status: "pending",
      },
      {
        id: "demo-leave-pending-002",
        employeeId: "dcf-0010",
        supervisorId: "dcf-0004",
        leaveType: "medical",
        startDate: addDaysToDateString(todayEat, 4),
        endDate: addDaysToDateString(todayEat, 4),
        totalDays: 1,
        reason: "Scheduled dental follow-up appointment in Upanga.",
        attachmentUrls: [],
        status: "pending",
      },
      {
        id: "demo-leave-active-003",
        employeeId: "dcf-0015",
        supervisorId: "dcf-0013",
        leaveType: "annual",
        startDate: addDaysToDateString(todayEat, -1),
        endDate: addDaysToDateString(todayEat, 1),
        totalDays: 3,
        reason: "Approved family travel leave in Morogoro.",
        attachmentUrls: [],
        status: "approved",
        reviewedById: "dcf-0013",
        reviewerNote: "Handover completed with Bakari.",
        reviewedAt: eatTs(addDaysToDateString(todayEat, -2), "15:10"),
      },
      {
        id: "demo-leave-approved-004",
        employeeId: "dcf-0012",
        supervisorId: "dcf-0002",
        leaveType: "excused",
        startDate: addDaysToDateString(todayEat, 5),
        endDate: addDaysToDateString(todayEat, 5),
        totalDays: 1,
        reason: "Quarterly donor review workshop in city center.",
        attachmentUrls: [],
        status: "approved",
        reviewedById: "dcf-0002",
        reviewerNote: "Approved for donor presentation.",
        reviewedAt: eatTs(addDaysToDateString(todayEat, -1), "11:00"),
      },
      {
        id: "demo-leave-rejected-005",
        employeeId: "dcf-0007",
        supervisorId: "dcf-0002",
        leaveType: "excused",
        startDate: addDaysToDateString(todayEat, -3),
        endDate: addDaysToDateString(todayEat, -3),
        totalDays: 1,
        reason: "Personal errand during morning depot unloading.",
        attachmentUrls: [],
        status: "rejected",
        reviewedById: "dcf-0002",
        reviewerNote: "Rescheduled after morning supply truck dispatch.",
        reviewedAt: eatTs(addDaysToDateString(todayEat, -4), "16:30"),
      },
    ])
    .onConflictDoNothing()

  console.log(
    "[seed-demo] 9) Seeding settings, notifications & realistic audit logs..."
  )
  await db
    .insert(portalSettings)
    .values({
      id: "global",
      rankingsPublished: true,
      rankingsPublishedAt: new Date(),
      rankingsPublishedBy: "dcf-0001",
    })
    .onConflictDoUpdate({
      target: portalSettings.id,
      set: { rankingsPublished: true, rankingsPublishedBy: "dcf-0001" },
    })

  await db
    .insert(notifications)
    .values([
      {
        id: "demo-notif-001",
        recipientUserId: "dcf-0003",
        title: "Welcome to Dar Charity Operations",
        message: "You have 1 active task assigned in Kinondoni.",
        type: "task",
        href: "/tasks",
        isRead: false,
      },
      {
        id: "demo-notif-002",
        recipientUserId: "dcf-0004",
        title: "Pending Leave Approval (Neema Lucas)",
        message: "Bagamoyo field transit request awaits your review.",
        type: "leave",
        href: "/leave",
        isRead: false,
      },
      {
        id: "demo-notif-003",
        recipientUserId: "dcf-0002",
        title: "Evening Report Submitted (DCF-0005)",
        message: "Baraka Mushi completed their Evening Report for today.",
        type: "report_submitted",
        href: "/grading",
        isRead: false,
      },
    ])
    .onConflictDoNothing()

  await db.insert(auditLogs).values([
    {
      id: createId(),
      actorUserId: "dcf-0001",
      actorRole: "super_admin",
      action: "department.created",
      entityType: "department",
      entityId: DEPT_IDS.education,
      metadata: { name: "Youth Education & Scholarships", code: "EDU-YOUTH" },
      ipAddress: "127.0.0.1",
    },
    {
      id: createId(),
      actorUserId: "dcf-0001",
      actorRole: "super_admin",
      action: "shift.updated",
      entityType: "shift",
      entityId: SHIFT_IDS.earlyLogistics,
      metadata: { startTime: "07:00", endTime: "15:30" },
      ipAddress: "127.0.0.1",
    },
    {
      id: createId(),
      actorUserId: "dcf-0002",
      actorRole: "supervisor",
      action: "grade.manualOverride",
      entityType: "performance_grade",
      entityId: `demo-grd-DCF-0003-${addDaysToDateString(todayEat, -1)}`,
      metadata: { totalScore: 98, letterGrade: "A" },
      ipAddress: "127.0.0.1",
    },
    {
      id: createId(),
      actorUserId: "dcf-0001",
      actorRole: "super_admin",
      action: "task.dispatched",
      entityType: "task_assignment",
      entityId: "demo-task-admin-005",
      metadata: { priority: "urgent", recipientCount: 1 },
      ipAddress: "127.0.0.1",
    },
    {
      id: createId(),
      actorUserId: "dcf-0013",
      actorRole: "supervisor",
      action: "leave.approved",
      entityType: "leave_request",
      entityId: "demo-leave-active-003",
      metadata: { employeeId: "dcf-0015", totalDays: 3 },
      ipAddress: "127.0.0.1",
    },
    {
      id: createId(),
      actorUserId: "dcf-0001",
      actorRole: "super_admin",
      action: "employee.demo_seed",
      entityType: "system",
      entityId: "seed-demo",
      metadata: { staffCount: DEMO_STAFF.length, todayEat },
      ipAddress: "127.0.0.1",
    },
  ])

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

  console.log(
    `[seed-demo] Done! ${DEMO_STAFF.length} versatile staff accounts (6 depts, 4 shifts, 12-day history, 2 archives, 7 tasks, 5 leave requests) ready.`
  )
}

seedDemo()
  .catch((err) => {
    console.error("[seed-demo] Failed:", err)
    process.exitCode = 1
  })
  .finally(async () => {
    await Promise.allSettled([pgClient.end({ timeout: 5 }), getRedis().quit()])
  })
