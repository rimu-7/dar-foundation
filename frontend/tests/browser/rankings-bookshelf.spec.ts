import { expect, test } from "@playwright/test"
import { authenticateAdmin } from "./auth"

for (const device of [
  {
    name: "desktop",
    width: 1440,
    height: 1000,
    reducedMotion: "no-preference" as const,
  },
  {
    name: "mobile",
    width: 390,
    height: 844,
    reducedMotion: "no-preference" as const,
  },
  {
    name: "reduced-motion",
    width: 1440,
    height: 1000,
    reducedMotion: "reduce" as const,
  },
]) {
  for (const shelf of ["daily", "archive"] as const) {
    test(`${shelf} bookshelf stays mounted during selection on ${device.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: device.width, height: device.height })
      await page.emulateMedia({ reducedMotion: device.reducedMotion })
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await authenticateAdmin(page.context())
      await page.goto(`/rankings?tab=${shelf}`)
      const books = page.locator('[data-slot="bookshelf-trigger"]')
      await expect(books.first()).toBeVisible()
      expect(await books.count()).toBeGreaterThan(1)
      // Locator filters the existing buttons rather than their descendants.
      const closed = page
        .locator('[data-slot="bookshelf-trigger"][aria-expanded="false"]')
        .first()
      const original = await closed.elementHandle()
      expect(original).not.toBeNull()
      const viewport = page.locator("[data-bookshelf-viewport]").first()
      await viewport.scrollIntoViewIfNeeded()
      const scrollY = await page.evaluate(() => window.scrollY)
      const search = page.getByRole("textbox", {
        name: shelf === "daily" ? "Search daily winners" : /Search/,
      })
      // Keep the filter unchanged while the ranking request is pending.
      const searchValue = await search.inputValue()
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      let requested = false
      await page.route("**/rankings?**", async (route) => {
        if (route.request().headers()["rsc"] !== "1") {
          await route.continue()
          return
        }
        requested = true
        await gate
        await route.continue()
      })
      try {
        await closed.click()

        await expect.poll(() => requested).toBe(true)
        expect(await original!.evaluate((element) => element.isConnected)).toBe(
          true
        )
        await expect(
          page.locator('[data-slot="bookshelf-trigger"][aria-expanded="true"]')
        ).toHaveCount(1)
        // Closing a book while its request is pending must stay closed after
        // that response arrives; a new render must not reopen it.
        const bounds = await original!.boundingBox()
        expect(bounds).not.toBeNull()
        await page.mouse.click(
          bounds!.x + Math.min(bounds!.width / 2, 80),
          bounds!.y + bounds!.height / 2
        )

        await expect(
          page.locator('[data-slot="bookshelf-trigger"][aria-expanded="true"]')
        ).toHaveCount(0)
      } finally {
        release()
      }
      await page.waitForLoadState("networkidle")

      expect(await original!.evaluate((element) => element.isConnected)).toBe(
        true
      )
      await expect(search).toHaveValue(searchValue)
      await expect(
        page.locator('[data-slot="bookshelf-trigger"][aria-expanded="true"]')
      ).toHaveCount(0)
      // Keyboard opening and Escape work without losing focus or fading out.

      await original!.focus()

      await page.keyboard.press("Enter")
      await expect(
        page.locator('[data-slot="bookshelf-trigger"][aria-expanded="true"]')
      ).toHaveCount(1)
      await page.keyboard.press("Escape")
      await expect(
        page.locator('[data-slot="bookshelf-trigger"][aria-expanded="true"]')
      ).toHaveCount(0)
      expect(
        await original!.evaluate(
          (element) => element === document.activeElement
        )
      ).toBe(true)
      await page.keyboard.press("Enter")
      await expect(
        page.locator('[data-slot="bookshelf-cover"][inert]')
      ).toHaveCount((await books.count()) - 1)
      // Horizontal reveal must not scroll the document or overflow the page.
      expect(
        Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)
      ).toBeLessThan(3)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth
        )
      ).toBe(false)
      await page.screenshot({
        path: `/tmp/habib-${shelf}-${device.name}.png`,
        fullPage: true,
      })
      expect(errors).toEqual([])
    })
  }
}

test("browser history restores the selected book and ranking tab", async ({
  page,
}) => {
  await authenticateAdmin(page.context())
  for (const shelf of ["daily", "archive"]) {
    await page.goto(`/rankings?tab=${shelf}`)
    const open = page.locator(
      '[data-slot="bookshelf-trigger"][aria-expanded="true"]'
    )
    await expect(open).toHaveCount(1)
    const original = await open.elementHandle()
    const next = page
      .locator('[data-slot="bookshelf-trigger"][aria-expanded="false"]')
      .first()
    const selected = await next.elementHandle()
    await next.click()
    await page.waitForLoadState("networkidle")
    expect(await selected!.getAttribute("aria-expanded")).toBe("true")
    await page.goBack()
    await expect
      .poll(() => original!.getAttribute("aria-expanded"))
      .toBe("true")
    expect(await selected!.getAttribute("aria-expanded")).toBe("false")
    await page.goForward()
    await expect
      .poll(() => selected!.getAttribute("aria-expanded"))
      .toBe("true")
  }
  await page.getByRole("tab", { name: /Employee of the Day/ }).click()
  await expect(
    page.getByRole("tab", { name: /Employee of the Day/ })
  ).toHaveAttribute("aria-selected", "true")
  await page.getByRole("tab", { name: /Running Month/ }).click()
  await expect(
    page.getByRole("tab", { name: /Running Month/ })
  ).toHaveAttribute("aria-selected", "true")
  await page.goBack()
  await expect(
    page.getByRole("tab", { name: /Employee of the Day/ })
  ).toHaveAttribute("aria-selected", "true")
})
