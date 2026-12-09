import { expect, test } from "@playwright/test"

const email = process.env.TEST_LOGIN_EMAIL
const password = process.env.TEST_LOGIN_PASSWORD

if (!email || !password)
  throw new Error(
    "Set TEST_LOGIN_EMAIL and TEST_LOGIN_PASSWORD for browser tests."
  )

test("login and all modules render with Hono as the sole backend", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "warning" && message.text().startsWith("Base UI:"))
      errors.push(message.text())
  })
  page.on("request", (request) => {
    expect(request.headers()["next-action"]).toBeUndefined()
  })
  await page.goto("/dashboard")
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel("Organization Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign In", exact: false }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 })
  await expect(
    page.getByText("Unable to load this page", { exact: true })
  ).toHaveCount(0)

  for (const route of [
    "employees",
    "attendance",
    "reports/daily",
    "grading",
    "rankings",
    "tasks",
    "leave",
    "shifts",
    "analytics",
    "audit",
  ]) {
    await page.goto(`/${route}`)
    await page.waitForLoadState("networkidle")
    if (route === "attendance") {
      await expect(
        page.getByText("Daily Check-In / Check-Out", { exact: true })
      ).toHaveCount(0)
      await expect(
        page.getByText("Cookies & Location Access", { exact: true })
      ).toHaveCount(0)
    }
    if (route === "reports/daily") {
      await expect(
        page.getByText("Morning Check-In Required First", { exact: true })
      ).toHaveCount(0)
      await expect(page.getByText(/Today's Submission Flow/)).toHaveCount(0)
      await expect(
        page.getByRole("button", { name: "Submit Morning Plan", exact: true })
      ).toHaveCount(0)
    }
    if (route === "leave") {
      await expect(
        page.getByRole("button", { name: /My Leave Requests/ })
      ).toHaveCount(0)
      await expect(
        page.getByText("Request Leave or Excused Absence", { exact: true })
      ).toHaveCount(0)
      await expect(
        page.getByRole("button", { name: /Organization Approvals/ })
      ).toBeVisible()
    }
    await expect(
      page.getByRole("heading", { name: "Unable to load this page" })
    ).toHaveCount(0)
    await expect(
      page.getByRole("heading", { name: "Access restricted" })
    ).toHaveCount(0)
  }
  await page.goto("/employees/dcf-0003")
  await expect(
    page.getByText("Attendance and performance", { exact: true })
  ).toBeVisible()
  await page.screenshot({
    path: "/tmp/habib-integrated-profile-desktop.png",
    fullPage: true,
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/attendance")
  await page.waitForLoadState("networkidle")
  await expect(page.getByLabel("Attendance Date")).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  )
  expect(overflow).toBe(false)
  await page.screenshot({
    path: "/tmp/habib-integrated-attendance-mobile.png",
    fullPage: true,
  })
  expect(errors).toEqual([])
})

test("a failed interactive API request offers recovery without exposing server details", async ({
  page,
}) => {
  const login = await page.request.post(
    "http://localhost:4000/api/auth/sign-in/email",
    { headers: { Origin: "http://localhost:3000" }, data: { email, password } }
  )
  expect(login.ok()).toBe(true)
  await page.route("**/api/v1/notifications", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "private SQL connection string" }),
    })
  )
  await page.goto("/dashboard")
  await page.getByLabel("Open notifications").click()
  await expect(
    page.getByRole("button", { name: "Try again", exact: true })
  ).toBeVisible()
  await expect(
    page.getByText("private SQL connection string", { exact: true })
  ).toHaveCount(0)
})

for (const account of [
  { role: "supervisor", email: "supervisor@habib.dev" },
  { role: "employee", email: "amina@darfoundation.online" },
]) {
  test(`${account.role} sees their scoped modules and cannot open administration`, async ({
    page,
  }) => {
    const result = await page.request.post(
      "http://localhost:4000/api/auth/sign-in/email",
      {
        headers: { Origin: "http://localhost:3000" },
        data: { email: account.email, password },
      }
    )
    expect(result.ok()).toBe(true)
    const me = await page.request.get("http://localhost:4000/api/v1/me")
    expect((await me.json()).user.role).toBe(account.role)
    for (const route of [
      "dashboard",
      "attendance",
      "reports/daily",
      "tasks",
      "leave",
      "rankings",
    ]) {
      await page.goto(`/${route}`)
      await page.waitForLoadState("networkidle")
      if (route === "attendance")
        await expect(
          page.getByText("Daily Check-In / Check-Out", { exact: true })
        ).toBeVisible()
      if (route === "leave")
        await expect(
          page.getByRole("button", { name: /My Leave Requests/ })
        ).toBeVisible()
      await expect(
        page.getByRole("heading", { name: "Unable to load this page" })
      ).toHaveCount(0)
      await expect(
        page.getByRole("heading", { name: "Access restricted" })
      ).toHaveCount(0)
    }
    await page.goto("/employees")
    await expect(page).toHaveURL(/\/dashboard/)
    await page.request.post("http://localhost:4000/api/auth/sign-out", {
      headers: { Origin: "http://localhost:3000" },
      data: {},
    })
    await page.reload()
    await expect(page).toHaveURL(/\/login/)
  })
}

test("anonymous server redirects preserve the complete local return URL", async ({
  page,
}) => {
  await page.goto("/tasks?section=sent&search=quarterly&page=2")
  await expect(page).toHaveURL(/\/login\?next=/)
  const url = new URL(page.url())
  expect(url.searchParams.get("next")).toBe(
    "/tasks?section=sent&search=quarterly&page=2"
  )
})
