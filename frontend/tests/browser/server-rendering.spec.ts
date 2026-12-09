import { expect, test } from "@playwright/test"
import { authenticateAdmin } from "./auth"
test("authenticated read pages contain data and work without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL: process.env.TEST_FRONTEND_URL || "http://localhost:3000",
  })
  try {
    await authenticateAdmin(context)
    const page = await context.newPage()
    for (const route of ["/dashboard", "/employees", "/audit"]) {
      const response = await page.goto(route)
      expect(response?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: "Unable to load this page" })
      ).toHaveCount(0)
      const html = await response!.text()
      expect(html).not.toContain("BETTER_AUTH_SECRET=")
      expect(html).not.toContain("DATABASE_URL=")
      if (route === "/employees")
        await expect(
          page.locator('a[href^="/employees/"]').first()
        ).toBeVisible()
      if (route === "/dashboard")
        await expect(
          page.getByText("Attendance & Report Status", { exact: false })
        ).toBeVisible()
    }
    await page.goto("/employees")
    const profile = page.locator('a[href^="/employees/"]').first()
    await profile.click()
    await expect(
      page.getByText("Attendance and performance", { exact: true })
    ).toBeVisible()
  } finally {
    await context.close()
  }
})
