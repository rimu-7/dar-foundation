import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ApiError, readApiResponse } from "../lib/api/errors"
import { isSafeHttpsUrl, safeHttpsUrl } from "../lib/validation"

describe("frontend safeHttpsUrl validation", () => {
  it("allows public HTTPS upload URLs", () => {
    assert.equal(
      isSafeHttpsUrl("https://utfs.io/f/field-proof-01.webp"),
      true
    )
    assert.equal(
      safeHttpsUrl.safeParse("https://cdn.ufs.sh/f/avatar.webp").success,
      true
    )
  })

  it("blocks XSS schemes, insecure HTTP, and private hosts", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "file:///etc/passwd",
      "http://example.com/photo.png",
      "https://localhost:4000/health",
      "https://127.0.0.1/internal",
      "https://169.254.169.254/latest/meta-data/",
      "https://user:pass@utfs.io/f/avatar.webp",
    ]) {
      assert.equal(isSafeHttpsUrl(url), false, `Expected reject: ${url}`)
      assert.equal(safeHttpsUrl.safeParse(url).success, false)
    }
  })
})

describe("readApiResponse rate-limit & upload error formatting", () => {
  it("surfaces exact Retry-After seconds on 429 responses", async () => {
    const response = new Response(
      JSON.stringify({ error: "Too many requests." }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "14",
        },
      }
    )

    await assert.rejects(
      () => readApiResponse(response),
      (error: unknown) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, 429)
        assert.equal(error.retryAfter, 14)
        assert.match(error.message, /14s/)
        return true
      }
    )
  })

  it("surfaces clear message on 413 payload-too-large responses", async () => {
    const response = new Response(
      JSON.stringify({ error: "File exceeds the 12 MB maximum upload size." }),
      {
        status: 413,
        headers: { "Content-Type": "application/json" },
      }
    )

    await assert.rejects(
      () => readApiResponse(response),
      (error: unknown) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, 413)
        assert.match(error.message, /12 MB/)
        return true
      }
    )
  })
})
