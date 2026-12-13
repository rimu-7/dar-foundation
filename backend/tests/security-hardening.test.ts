import { after, describe, it } from "node:test"
import assert from "node:assert/strict"
import { isSafeHttpsUrl, safeHttpsUrl } from "../src/lib/validation.js"
import { isMatchingBearerSecret } from "../src/middleware/auth.js"
import { getRedis } from "../src/lib/redis.js"

after(() => {
  try {
    getRedis().disconnect()
  } catch {
    /* ignore */
  }
})

describe("safeHttpsUrl validation", () => {
  it("accepts public HTTPS URLs including UploadThing assets", () => {
    assert.equal(
      isSafeHttpsUrl("https://utfs.io/f/abc123-proof.webp"),
      true
    )
    assert.equal(
      isSafeHttpsUrl("https://app.ufs.sh/f/employee-photo-123.webp"),
      true
    )
    assert.equal(
      safeHttpsUrl.safeParse("https://darcharityfoundation.com.de/file.pdf")
        .success,
      true
    )
  })

  it("blocks non-HTTPS schemes that can cause XSS or local file access", () => {
    for (const dangerous of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "http://example.com/insecure.png",
      "ftp://example.com/file.pdf",
    ]) {
      assert.equal(isSafeHttpsUrl(dangerous), false, `Expected reject: ${dangerous}`)
      assert.equal(safeHttpsUrl.safeParse(dangerous).success, false)
    }
  })

  it("blocks loopback, private-network, and credential-bearing URLs", () => {
    for (const blocked of [
      "https://localhost/admin",
      "https://127.0.0.1:4000/metrics",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.5/internal",
      "https://192.168.1.1/router",
      "https://172.16.0.10/service",
      "https://[::1]/secret",
      "https://postgres.internal/db",
      "https://user:pass@utfs.io/f/file.webp",
    ]) {
      assert.equal(isSafeHttpsUrl(blocked), false, `Expected reject: ${blocked}`)
    }
  })
})

describe("isMatchingBearerSecret", () => {
  it("matches exact Bearer token and rejects mismatches or empty secrets", () => {
    assert.equal(
      isMatchingBearerSecret("Bearer super-secret-token", "super-secret-token"),
      true
    )
    assert.equal(
      isMatchingBearerSecret("Bearer super-secret-token", "  super-secret-token  "),
      true
    )
    assert.equal(
      isMatchingBearerSecret("Bearer wrong-secret-token", "super-secret-token"),
      false
    )
    assert.equal(
      isMatchingBearerSecret("Bearer short", "super-secret-token"),
      false
    )
    assert.equal(isMatchingBearerSecret("Bearer ", ""), false)
    assert.equal(isMatchingBearerSecret(undefined, "super-secret-token"), false)
  })
})
