import { expect, type BrowserContext } from "@playwright/test"

// Read-only UI cases share one test session in memory. Do not weaken login limits
// or persist cookies/traces merely to authenticate every viewport separately.
let cookies: Awaited<ReturnType<BrowserContext["cookies"]>> | undefined
export async function authenticateAdmin(context: BrowserContext) {
  if (!cookies) {
    const email = process.env.TEST_LOGIN_EMAIL
    const password = process.env.TEST_LOGIN_PASSWORD
    if (!email || !password)
      throw new Error(
        "Set TEST_LOGIN_EMAIL and TEST_LOGIN_PASSWORD for browser tests."
      )
    const response = await context.request.post(
      "http://localhost:4000/api/auth/sign-in/email",
      {
        headers: { Origin: "http://localhost:3000" },
        data: {
          email,
          password,
        },
      }
    )
    expect(response.ok()).toBe(true)
    cookies = await context.cookies("http://localhost:4000")
  }
  await context.addCookies(cookies)
}
