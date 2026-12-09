import assert from "node:assert/strict"
import { test } from "node:test"
import { browserAuthResponse } from "../src/lib/auth-response.js"
test("browser auth keeps cookies but omits both raw and signed bearer tokens", async () => {
  const headers = new Headers({
    "Content-Type": "application/json",
    "set-auth-token": "signed-private-token",
  })
  headers.append(
    "Set-Cookie",
    "__Secure-dar_auth.session_token=private; HttpOnly; Secure"
  )
  const response = await browserAuthResponse(
    new Request("https://api.example.test/api/auth/sign-in/email", {
      headers: { Origin: "https://web.example.test" },
    }),
    new Response(
      JSON.stringify({
        token: "raw-private-token",
        session: { id: "public-session-id", token: "raw-private-token" },
        user: { id: "user-id" },
      }),
      { headers }
    )
  )
  assert.equal(response.headers.has("set-auth-token"), false)
  assert.match(response.headers.get("set-cookie")!, /HttpOnly/)
  assert.deepEqual(await response.json(), {
    session: { id: "public-session-id" },
    user: { id: "user-id" },
  })
})
test("native clients still receive the signed opaque bearer header", async () => {
  const response = await browserAuthResponse(
    new Request("https://api.example.test/api/auth/sign-in/email"),
    Response.json(
      { token: "raw" },
      { headers: { "set-auth-token": "signed-native-token" } }
    )
  )
  assert.equal(response.headers.get("set-auth-token"), "signed-native-token")
})
test("same-origin browser GET requests cannot recover tokens by omitting Origin", async () => {
  const response = await browserAuthResponse(
    new Request("https://web.example.test/api/auth/get-session", {
      headers: { "Sec-Fetch-Site": "same-origin" },
    }),
    Response.json(
      { session: { token: "raw", id: "session-id" } },
      { headers: { "set-auth-token": "signed" } }
    )
  )
  assert.equal(JSON.stringify(await response.json()).includes("raw"), false)
  assert.equal(response.headers.has("set-auth-token"), false)
})
