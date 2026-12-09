import { randomUUID } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import { eq, or, sql } from "drizzle-orm"
import {
  account,
  db,
  departments,
  employeeProfiles,
  pgClient,
  portalSettings,
  user,
} from "./index.js"
import { getEatDateString } from "../lib/timezone.js"

try {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.SEED_ADMIN_PASSWORD
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(or(eq(user.role, "super_admin"), eq(user.role, "admin")))
    .limit(1)
  if (existing.length) {
    console.log(
      "[bootstrap] An administrator already exists; credentials and records were left unchanged."
    )
  } else {
    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password ||
      password.length < 12
    ) {
      throw new Error(
        "Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (at least 12 characters) before bootstrapping."
      )
    }
    const passwordHash = await hashPassword(password)
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(904202)`)
      const admins = await tx
        .select({ id: user.id })
        .from(user)
        .where(or(eq(user.role, "super_admin"), eq(user.role, "admin")))
        .limit(1)
      if (admins.length) return
      const departmentId = randomUUID()
      const userId = randomUUID()
      await tx.insert(departments).values({
        id: departmentId,
        name: "Administration",
        code: "ADMIN",
        description: "Organization administration",
      })
      await tx.insert(user).values({
        id: userId,
        name: "Super Administrator",
        email,
        emailVerified: true,
        role: "super_admin",
        mustChangePassword: false,
        banned: false,
      })
      await tx.insert(account).values({
        id: randomUUID(),
        userId,
        accountId: userId,
        providerId: "credential",
        password: passwordHash,
      })
      await tx.insert(employeeProfiles).values({
        id: userId,
        employeeCode: "DCF-0001",
        departmentId,
        jobTitle: "System Administrator",
        hireDate: getEatDateString(),
        shiftId: null,
      })
      await tx
        .insert(portalSettings)
        .values({ id: "global", rankingsPublished: false })
        .onConflictDoNothing()
    })
    console.log(
      "[bootstrap] Initial administrator created. No demo accounts were added."
    )
  }
} catch (error) {
  console.error(
    "[bootstrap] Failed:",
    error instanceof Error ? error.message : error
  )
  process.exitCode = 1
} finally {
  await pgClient.end({ timeout: 5 })
}
