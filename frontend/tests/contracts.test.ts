import assert from "node:assert/strict"
import { test } from "node:test"
import { projectPortalData } from "../lib/api/contracts"
import { redactMetadata } from "../lib/api/redact"
const session = {
  ok: true,
  eatDate: "2026-12-06",
  rankingsPublished: false,
  profile: null,
  user: {
    id: "employee",
    name: "Employee",
    email: "person@example.test",
    role: "employee",
    image: null,
    banned: false,
    mustChangePassword: false,
  },
}
test("read contracts project unknown fields out before data reaches client props", () => {
  const result = projectPortalData("/session", {
    ...session,
    token: "never-serialize",
    user: { ...session.user, passwordHash: "never-serialize" },
  })
  assert.equal("token" in result, false)
  assert.equal("passwordHash" in result.user, false)
})
test("malformed authorization and account fields cannot masquerade as a session", () => {
  assert.throws(() =>
    projectPortalData("/session", {
      ...session,
      user: { ...session.user, role: "owner" },
    })
  )
  assert.throws(() =>
    projectPortalData("/session", {
      ...session,
      user: { ...session.user, banned: "false" },
    })
  )
})
test("audit metadata redacts nested credentials and private connection strings", () => {
  assert.deepEqual(
    redactMetadata({
      action: "review",
      nested: { authToken: "private", text: "postgresql://private" },
      ids: ["public-record-id"],
    }),
    {
      action: "review",
      nested: { authToken: "[redacted]", text: "[redacted]" },
      ids: ["public-record-id"],
    }
  )
})
