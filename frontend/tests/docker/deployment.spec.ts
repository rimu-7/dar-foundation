import { expect, test } from "@playwright/test"
import type { IncomingHttpHeaders } from "node:http"
import https from "node:https"

const api = process.env.TEST_API_URL!
const frontend = process.env.TEST_FRONTEND_URL!
const email = process.env.TEST_LOGIN_EMAIL!
const password = process.env.TEST_LOGIN_PASSWORD!

test("HTTPS hostname routing, secure cookies, shared cache and revocation work in Docker", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/login")
  await page.getByLabel("Organization Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  const authResponseReady = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/auth/sign-in/email"
  )
  await page.getByRole("button", { name: "Sign In", exact: false }).click()
  const authResponse = await authResponseReady
  expect((await authResponse.allHeaders())["set-auth-token"]).toBeUndefined()
  expect("token" in (await authResponse.json())).toBe(false)
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 45_000 })
  await expect(
    page.getByRole("heading", { name: "Unable to load this page" })
  ).toHaveCount(0)
  const cookies = await page.context().cookies(frontend)
  const sessionCookie = cookies.find((cookie) =>
    cookie.name.includes("session_token")
  )
  expect(sessionCookie).toBeDefined()
  expect(sessionCookie?.domain).toBe(new URL(frontend).hostname)
  expect(sessionCookie?.secure).toBe(true)
  expect(sessionCookie?.httpOnly).toBe(true)
  expect(sessionCookie?.sameSite).toBe("Lax")

  expect(await page.evaluate(() => document.cookie.includes("dar_auth"))).toBe(
    false
  )
  const nativeLogin = await nativeRequest("/api/auth/sign-in/email", "POST", {
    email,
    password,
  })
  expect(nativeLogin.status).toBe(200)
  const nativeToken = nativeLogin.headers["set-auth-token"]
  expect(typeof nativeToken).toBe("string")
  const bootstrap = await nativeRequest(
    "/api/v1/mobile/bootstrap",
    "GET",
    undefined,
    String(nativeToken)
  )
  expect(bootstrap.status).toBe(200)
  expect(bootstrap.body.user?.role).toBe("super_admin")
  expect(
    (
      await nativeRequest(
        "/api/v1/mobile/logout",
        "POST",
        {},
        String(nativeToken)
      )
    ).status
  ).toBe(200)

  // Make requests through the actual browser so DNS overrides and cross-origin cookies apply.
  const request = async (path: string, method = "GET", body?: unknown) =>
    page.evaluate(
      async ({ api, path, method, body }) => {
        const response = await fetch(`${api}${path}`, {
          method,
          credentials: "include",
          headers:
            body === undefined
              ? undefined
              : {
                  "Content-Type": "application/json",
                  "Idempotency-Key": crypto.randomUUID(),
                },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
        return { status: response.status, body: await response.json() }
      },
      { api: frontend, path, method, body }
    )

  for (let i = 0; i < 4; i++)
    expect((await request("/api/v1/employees")).status).toBe(200)
  const unique = Date.now().toString(36)
  const created = await request("/api/v1/departments", "POST", {
    name: `Docker check ${unique}`,
    code: `TEST-${unique}`,
  })
  expect(created.status).toBe(201)
  for (let i = 0; i < 8; i++) {
    const directory = await request("/api/v1/employees")
    expect(directory.status).toBe(200)
    expect(
      directory.body.allDepartments.some(
        (department: { id: string }) => department.id === created.body.data.id
      )
    ).toBe(true)
  }
  expect(
    (await request("/api/v1/attendance/check-in", "POST", {})).status
  ).toBe(403)
  expect(
    await page.evaluate(async (frontend) => {
      return (await fetch(`${frontend}/api/v1/me`)).status
    }, frontend)
  ).toBe(200)

  await page.goto("/grading")
  await page
    .getByRole("button", { name: "Auto-Calculate All", exact: true })
    .click()
  await expect(
    page.getByText("Automatic grading queued", { exact: true })
  ).toBeVisible({ timeout: 45_000 })

  await page.goto("/analytics?pageSize=10&attendancePage=2")
  await page.getByLabel("Go to next page").click()
  await expect(page).toHaveURL(/attendancePage=3/)
  const searchResponse = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return (
      url.pathname === "/api/v1/analytics/directory" &&
      url.searchParams.get("search") === "TEST-0302"
    )
  })
  await page.getByLabel("Search employees").fill("TEST-0302")
  expect((await (await searchResponse).json()).items[0].employeeCode).toBe(
    "TEST-0302"
  )
  const downloadReady = page.waitForEvent("download")
  await page
    .getByRole("button", { name: "Export full CSV", exact: true })
    .click()
  await page
    .getByRole("link", { name: "Download CSV", exact: true })
    .last()
    .click()
  const download = await downloadReady
  expect(download.suggestedFilename()).toMatch(/\.csv$/)
  expect(await download.failure()).toBeNull()

  await page.goto("/employees")
  await expect(
    page.getByRole("heading", { name: "Unable to load this page" })
  ).toHaveCount(0)
  expect((await request("/api/auth/sign-out", "POST", {})).status).toBe(200)

  // Replaying the old cookie against different API replicas must remain unauthorized.
  await page.context().addCookies(cookies)
  for (let i = 0; i < 8; i++) {
    const oldSession = await page.evaluate(
      async ({ api }) => {
        const response = await fetch(`${api}/api/v1/me`, {
          credentials: "include",
        })
        return response.status
      },
      { api: frontend }
    )
    expect(oldSession).toBe(401)
  }
  expect(errors).toEqual([])
})

async function nativeRequest(
  path: string,
  method: string,
  body?: unknown,
  token?: string
): Promise<{
  status: number
  headers: IncomingHttpHeaders
  body: { user?: { role: string } }
}> {
  const url = new URL(path, api)
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: "127.0.0.1",
        port: url.port || "443",
        path: url.pathname + url.search,
        servername: url.hostname,
        method,
        rejectUnauthorized: false,
        headers: {
          Host: url.host,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
      },
      (response) => {
        let raw = ""
        response.on("data", (chunk) => {
          raw += chunk
        })
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode!,
              headers: response.headers,
              body: JSON.parse(raw),
            })
          } catch (error) {
            reject(error)
          }
        })
      }
    )
    request.on("error", reject)
    request.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

test("activation UI, required password change and a real network-drop outbox remain reliable", async ({
  page,
}) => {
  await page.goto("/login")
  await page.getByLabel("Organization Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign In", exact: false }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await page.goto("/employees")
  await page
    .getByRole("button", { name: "Register Employee", exact: true })
    .click()
  const unique = Date.now().toString(36)
  const employeeName = "Browser activation " + unique
  await page.locator("#reg-name").fill(employeeName)
  await page.locator("#reg-job").fill("Browser fixture")
  const createdReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/employees" &&
      response.request().method() === "POST"
  )
  await page
    .getByRole("button", { name: "Create Employee", exact: true })
    .click()
  const created = await (await createdReady).json()
  expect(created.success).toBe(true)
  await expect(
    page.getByRole("heading", {
      name: "Employee activation credential",
      exact: true,
    })
  ).toBeVisible()
  const firstCredential = await page
    .getByLabel("Temporary password", { exact: true })
    .inputValue()
  expect(firstCredential === created.data.temporaryPassword).toBe(true)
  expect(Date.parse(created.data.activationExpiresAt) > Date.now()).toBe(true)
  await page.getByRole("button", { name: "Close", exact: true }).click()
  await expect(
    page.getByLabel("Temporary password", { exact: true })
  ).toHaveCount(0)

  await page.goto("/employees?q=" + encodeURIComponent(employeeName))
  await page.locator('[data-slot="accordion-trigger"]').first().click()
  await page
    .getByRole("button", { name: "Reissue activation", exact: true })
    .click()
  const credential = page.getByLabel("Temporary password", { exact: true })
  await expect(credential).toBeVisible()
  const temporaryPassword = await credential.inputValue()
  expect(temporaryPassword !== firstCredential).toBe(true)
  await page.evaluate(async (frontend) => {
    await fetch(frontend + "/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  }, frontend)
  await page.goto("/login")
  await page.getByLabel("Organization Email").fill(created.data.email)
  await page.getByLabel("Password", { exact: true }).fill(temporaryPassword)
  await page.getByRole("button", { name: "Sign In", exact: false }).click()
  await expect(page).toHaveURL(/\/change-password/)
  await page.locator("#cp-current").fill(temporaryPassword)
  await page.locator("#cp-new").fill("Personal-browser-fixture-" + unique)
  await page.locator("#cp-confirm").fill("Personal-browser-fixture-" + unique)
  await page
    .getByRole("button", {
      name: "Save Password & Open Dashboard",
      exact: true,
    })
    .click()
  await expect(page).toHaveURL(/\/dashboard/)
  const checkin = await page.evaluate(async (frontend) => {
    const result = await fetch(frontend + "/api/v1/attendance/check-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "manual",
        manualLocation: "Browser test office",
      }),
    })
    return result.status
  }, frontend)
  expect(checkin).toBe(201)
  await page.goto("/reports/daily")
  const plan = "Prepare the browser integration field visit"
  await page.locator("#morning-plan").fill(plan)
  expect(await page.evaluate(() => navigator.onLine)).toBe(true)
  const morningUrl = frontend + "/api/v1/reports/daily/morning"
  await page.route(morningUrl, (route) => route.abort("internetdisconnected"))
  await page
    .getByRole("button", { name: "Submit Morning Plan", exact: true })
    .click()
  await expect(
    page.getByText("Saved to Offline Outbox", { exact: true })
  ).toBeVisible()
  const newer = "Newer draft remains unsent while the queued report syncs"
  await page.locator("#morning-plan").fill(newer)
  await page.unroute(morningUrl)
  await page.getByRole("button", { name: "Sync Now", exact: true }).click()
  await expect(
    page.getByText("Offline outbox synced", { exact: true })
  ).toBeVisible()
  await expect(page.locator("#morning-plan")).toHaveValue(newer)
  const savedPlan = await page.evaluate(async (frontend) => {
    const response = await fetch(frontend + "/api/v1/reports/daily")
    return (await response.json()).myTodayReport.plannedActivities
  }, frontend)
  expect(savedPlan).toBe(plan)
})
