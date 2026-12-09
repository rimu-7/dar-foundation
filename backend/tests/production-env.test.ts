import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const cwd = fileURLToPath(new URL("../", import.meta.url))
const base = {
  ...process.env,
  NODE_ENV: "production",
  DEPLOYMENT_MODE: "production",
  BETTER_AUTH_SECRET:
    "e7d32ae7c5b24a1dd43f10917b28053c08588bc70f2c43a673875eba7ce54189",
  BETTER_AUTH_URL: "https://backend.example.test",
  FRONTEND_URL: "https://example.test",
  CORS_ORIGINS: "https://example.test",
}
function check(
  extra: Record<string, string | undefined> = {},
  script = 'await import("./src/lib/env.ts")'
) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", script],
    { cwd, env: { ...base, ...extra }, encoding: "utf8" }
  )
}

test("production accepts the exact HTTPS frontend and rejects development tunnel origins", () => {
  const result = check(
    {},
    'const {isOriginAllowed}=await import("./src/lib/env.ts"); if (!isOriginAllowed("https://example.test") || isOriginAllowed("https://untrusted.trycloudflare.com")) process.exit(1)'
  )
  assert.equal(result.status, 0, result.stderr)
})
test("production requires an explicitly configured authentication secret", () => {
  const env: NodeJS.ProcessEnv = { ...base }
  delete env.BETTER_AUTH_SECRET
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      'await import("./src/lib/env.ts")',
    ],
    { cwd, env, encoding: "utf8" }
  )
  assert.notEqual(result.status, 0, result.stderr)
})
for (const [name, settings] of Object.entries({
  "placeholder authentication secrets": {
    BETTER_AUTH_SECRET: "change-this-placeholder-secret-before-production",
  },
  "implicit production with a development secret": {
    DEPLOYMENT_MODE: undefined,
    BETTER_AUTH_SECRET: "development-only",
  },
  "short authentication secrets": { BETTER_AUTH_SECRET: "too-short" },
  "HTTP authentication origins": {
    BETTER_AUTH_URL: "http://backend.example.test",
  },
  "HTTP frontend origins": { FRONTEND_URL: "http://example.test" },
  "wildcard CORS": { CORS_ORIGINS: "https://*.example.test" },
})) {
  test(`production rejects ${name}`, () => {
    assert.notEqual(check(settings).status, 0)
  })
}
