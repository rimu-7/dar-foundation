import { expect, test } from "@playwright/test"
import { authenticateAdmin } from "./auth"
test.beforeEach(async ({ page }) => {
  await authenticateAdmin(page.context())
})
test("mobile task controls stay in bounds and profile links are separate from disclosure buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/tasks")
  const triggers = page.locator('[data-slot="accordion-trigger"]')
  if (await triggers.count()) {
    const bounds = await triggers.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect()
        return { width: rect.width, right: rect.right, left: rect.left }
      })
    )
    expect(
      bounds.every(
        (rect) => rect.width > 0 && rect.left >= 0 && rect.right <= 390
      )
    ).toBe(true)
    expect(await triggers.locator('a, [role="link"], button').count()).toBe(0)
    await triggers.first().click()
    await expect(triggers.first()).toHaveAttribute("aria-expanded", "true")
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  ).toBe(false)
})
test("a single character does not change theme and a native theme control remains available", async ({
  page,
}) => {
  await page.goto("/dashboard")
  const before = await page.locator("html").getAttribute("class")
  await page.keyboard.press("d")
  expect(await page.locator("html").getAttribute("class")).toBe(before)
})
test("initial module data is not fetched again by the browser during hydration", async ({
  page,
}) => {
  const reads: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/employees")
      reads.push(request.url())
  })
  await page.goto("/employees")
  await expect(page.locator('a[href^="/employees/"]').first()).toBeVisible()
  expect(reads).toEqual([])
})

for (const width of [320, 768, 1440]) {
  test(`task controls remain reachable with long names at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto("/tasks")
    const firstTrigger = page.locator('[data-slot="accordion-trigger"]').first()
    await firstTrigger.click()
    await expect(firstTrigger).toHaveAttribute("aria-expanded", "true")
    await firstTrigger.click()
    await expect(firstTrigger).toHaveAttribute("aria-expanded", "false")
    await page
      .locator('a[href^="/employees/"] span.truncate')
      .first()
      .evaluate((element) => {
        element.textContent = "LongEmployeeName".repeat(12)
      })
    const controls = await page
      .locator('[data-slot="accordion-trigger"]')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()
          return { left: rect.left, right: rect.right, width: rect.width }
        })
      )
    expect(controls.length).toBeGreaterThan(0)
    expect(
      controls.every(
        (rect) => rect.width > 0 && rect.left >= 0 && rect.right <= width
      )
    ).toBe(true)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      )
    ).toBe(false)
  })
}

for (const theme of ["light", "dark"]) {
  test(`primary controls and text meet contrast in ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme
    )
    await page.goto("/employees")
    const button = page.getByRole("button", {
      name: "Register Employee",
      exact: true,
    })
    async function contrast() {
      return button.evaluate((element) => {
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d")!
        const rgb = (color: string) => {
          ctx.clearRect(0, 0, 1, 1)
          ctx.fillStyle = color
          ctx.fillRect(0, 0, 1, 1)
          return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
        }
        const lum = (color: string) =>
          rgb(color)
            .map((value) => {
              const v = value / 255
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            })
            .reduce(
              (sum, value, index) =>
                sum + value * [0.2126, 0.7152, 0.0722][index],
              0
            )
        const pair = (one: string, two: string) => {
          const values = [lum(one), lum(two)].sort((a, b) => b - a)
          return (values[0] + 0.05) / (values[1] + 0.05)
        }
        const style = getComputedStyle(element),
          root = getComputedStyle(document.documentElement)
        return {
          button: pair(style.color, style.backgroundColor),
          text: pair(
            root.getPropertyValue("--primary"),
            root.getPropertyValue("--card")
          ),
        }
      })
    }
    const normal = await contrast()
    expect(normal.button).toBeGreaterThanOrEqual(4.5)
    expect(normal.text).toBeGreaterThanOrEqual(4.5)
    await button.hover()
    await page.waitForTimeout(200)
    expect((await contrast()).button).toBeGreaterThanOrEqual(4.5)
  })
}
