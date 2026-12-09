import assert from "node:assert/strict"
import { test } from "node:test"
import { ApiError, readApiResponse } from "../lib/api/errors"
import { authCookieHeader, pageSearch } from "../lib/api/paths"
import { imageUploadError } from "../lib/uploads"
test("server forwarding admits only the exact Hono session cookie, including its secure variant", () => {
  assert.equal(
    authCookieHeader([
      { name: "dar_auth.session_token", value: "signed%2Bcookie" },
      { name: "analytics_id", value: "tracking" },
      { name: "dar_auth.session_data", value: "cached-private-data" },
      { name: "other.session_token", value: "wrong-auth" },
    ]),
    "dar_auth.session_token=signed%2Bcookie"
  )
  assert.equal(
    authCookieHeader([
      { name: "__Secure-dar_auth.session_token", value: "signed" },
    ]),
    "__Secure-dar_auth.session_token=signed"
  )
})
test("read failures retain safe correlation and retry metadata while masking server internals", async () => {
  await assert.rejects(
    readApiResponse(
      new Response(JSON.stringify({ error: "private SQL connection string" }), {
        status: 503,
        headers: { "x-request-id": "request-123", "retry-after": "12" },
      })
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.requestId === "request-123" &&
      error.retryAfter === 12 &&
      !error.message.includes("SQL")
  )
})
test("Next page search props become bounded single-valued URL parameters", () => {
  assert.equal(
    pageSearch({
      search: ["first", "second"],
      page: "2",
      empty: undefined,
    }).toString(),
    "search=first&page=2"
  )
})
test("upload controls match the backend's type and byte boundaries", () => {
  assert.equal(
    imageUploadError({ type: "image/webp", size: 12 * 1024 * 1024 }),
    null
  )
  assert.match(imageUploadError({ type: "image/svg+xml", size: 100 })!, /JPEG/)
  assert.match(
    imageUploadError({ type: "image/png", size: 12 * 1024 * 1024 + 1 })!,
    /12 MiB/
  )
})
