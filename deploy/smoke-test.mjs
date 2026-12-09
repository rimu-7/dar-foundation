import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { spawn } from "node:child_process"

const root = fileURLToPath(new URL("../", import.meta.url))
const scratch = await mkdtemp(resolve(tmpdir(), "habib-docker-"))
const project = `habib-smoke-${Date.now().toString(36)}`
const envFile = resolve(scratch, "smoke.env")
const httpsPort = process.env.DOCKER_TEST_HTTPS_PORT || "18443"
const httpPort = process.env.DOCKER_TEST_HTTP_PORT || "18080"
const secret = () => randomBytes(32).toString("hex")
const settings = {
  FRONTEND_DOMAIN: "frontend.darfoundation.test",
  API_DOMAIN: "backend.darfoundation.test",
  FRONTEND_URL: `https://frontend.darfoundation.test:${httpsPort}`,
  HONO_PUBLIC_URL: `https://backend.darfoundation.test:${httpsPort}`,
  ACME_EMAIL: "docker-test@example.test",
  POSTGRES_USER: "habib",
  POSTGRES_DB: "habib_management_test",
  POSTGRES_PASSWORD: secret(),
  BETTER_AUTH_SECRET: secret(),
  CRON_SECRET: secret(),
  SEED_ADMIN_EMAIL: "admin@docker.example.test",
  SEED_ADMIN_PASSWORD: secret(),
  HTTP_BIND_IP: "127.0.0.1",
  HTTP_PORT: httpPort,
  HTTPS_PORT: httpsPort,
  CADDY_GLOBAL_OPTIONS: "local_certs",
  APP_IMAGE: "habib-smoke-app",
  TOOLS_IMAGE: "habib-smoke-tools",
  TESTS_IMAGE: "habib-smoke-tests",
  BACKEND_IMAGE: "habib-smoke-api",
  FRONTEND_IMAGE: "habib-smoke-web",
  PROXY_IMAGE: "habib-smoke-proxy",
  IMAGE_TAG: "verify",
}
await writeFile(
  envFile,
  Object.entries(settings)
    .map(([key, value]) => `${key}=${value}\n`)
    .join(""),
  { mode: 0o600 }
)

function run(command, args, options = {}) {
  return new Promise((done, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...settings, ...options.env },
      stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    })
    let output = "",
      errors = ""
    child.stdout?.on("data", (chunk) => {
      output += chunk
    })
    child.stderr?.on("data", (chunk) => {
      errors += chunk
    })
    child.on("error", reject)
    child.on("exit", (code) =>
      code === 0
        ? done(output.trim())
        : reject(
            new Error(`${command} failed (${code}): ${errors.slice(-1500)}`)
          )
    )
  })
}
const composeArgs = [
  "compose",
  "--project-name",
  project,
  "--env-file",
  envFile,
  "-f",
  "compose.production.yml",
]
const compose = (args, options) =>
  run("docker", [...composeArgs, ...args], options)
const pause = (milliseconds) =>
  new Promise((done) => setTimeout(done, milliseconds))
async function healthy(service) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const ids = (await compose(["ps", "-q", service], { capture: true }))
      .split("\n")
      .filter(Boolean)
    if (ids.length) {
      const status = await run(
        "docker",
        ["inspect", "--format", "{{.State.Health.Status}}", ...ids],
        { capture: true }
      )
      if (status.split("\n").every((value) => value === "healthy")) return
    }
    await pause(1000)
  }
  throw new Error(`${service} did not become healthy`)
}
async function browserChecks() {
  await run(
    "pnpm",
    [
      "--dir",
      "frontend",
      "exec",
      "playwright",
      "test",
      "--config",
      "playwright.docker.config.ts",
    ],
    {
      env: {
        TEST_FRONTEND_URL: settings.FRONTEND_URL,
        TEST_API_URL: settings.HONO_PUBLIC_URL,
        TEST_LOGIN_EMAIL: settings.SEED_ADMIN_EMAIL,
        TEST_LOGIN_PASSWORD: settings.SEED_ADMIN_PASSWORD,
      },
    }
  )
}

async function verifyAccessLogs(service) {
  const raw = await compose(["logs", "--no-color", service], { capture: true })
  for (const secretValue of [settings.POSTGRES_PASSWORD, settings.BETTER_AUTH_SECRET, settings.CRON_SECRET, settings.SEED_ADMIN_PASSWORD])
    assert.ok(!raw.includes(secretValue), "A private environment value appeared in service logs")
  let checked = 0
  for (const line of raw.split("\n")) {
    const start = line.indexOf('{"level"')
    if (start < 0) continue
    let entry
    try { entry = JSON.parse(line.slice(start)) } catch { continue }
    if (!entry.logger?.startsWith("http.log.access")) continue
    checked++
    for (const headers of [entry.request?.headers ?? {}, entry.resp_headers ?? {}])
      assert.ok(!Object.keys(headers).some(key => ["authorization", "proxy-authorization", "cookie", "set-cookie", "set-auth-token"].includes(key.toLowerCase())), "A credential header appeared in an access log")
  }
  assert.ok(checked > 0, "No access logs were available to verify")
}

// Serialized into node -e running as the frontend UID inside the combined container.
function verifyFrontendIsolationAndKill() {
  const fs = require("node:fs")
  let frontendPid
  for (const entry of fs.readdirSync("/proc")) {
    if (String(Number(entry)) !== entry) continue
    let command
    try { command = fs.readFileSync(`/proc/${entry}/cmdline`, "utf8") } catch { continue }
    if (/node\u0000dist\/index.js/.test(command)) {
      let denied = false
      try { fs.readFileSync(`/proc/${entry}/environ`) } catch { denied = true }
      if (!denied) throw new Error("Frontend UID can read backend environment")
    }
    try {
      if (fs.readlinkSync(`/proc/${entry}/cwd`) === "/app/frontend") frontendPid = entry
    } catch { /* Other UIDs are intentionally inaccessible. */ }
  }
  if (!frontendPid) throw new Error("Frontend process was not found")
  const environment = fs.readFileSync(`/proc/${frontendPid}/environ`, "utf8")
  if (/DATABASE_URL=|BETTER_AUTH_SECRET=|REDIS_URL=|UPLOADTHING_TOKEN=/.test(environment)) throw new Error("Frontend inherited backend secrets")
  if (!environment.includes("HONO_INTERNAL_URL=")) throw new Error("Missing internal presentation transport")
  const privateValues = [process.env.DATABASE_URL, process.env.REDIS_URL, process.env.BETTER_AUTH_SECRET, process.env.CRON_SECRET, process.env.POSTGRES_PASSWORD, process.env.UPLOADTHING_TOKEN, process.env.HONO_INTERNAL_URL].filter(value => value && value.length > 10)
  let files = 0, bytes = 0, gzipBytes = 0
  const zlib = require("node:zlib")
  function scan(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const path = directory + "/" + entry.name
      if (entry.isDirectory()) scan(path)
      else if (entry.name.endsWith(".js")) {
        const source = fs.readFileSync(path)
        if (privateValues.some(value => source.includes(value))) throw new Error("A private environment value reached a browser JavaScript asset")
        files++; bytes += source.length; gzipBytes += zlib.gzipSync(source).length
      }
    }
  }
  scan("/app/frontend/.next/static")
  console.log(JSON.stringify({ event: "frontend.bundle.verified", files, bytes, gzipBytes }))
  process.kill(Number(frontendPid), "SIGKILL")
  console.log("Frontend UID and environment isolation verified; testing process recovery.")
}

try {
  await compose(["--profile", "combined", "config", "--quiet"])
  await compose([
    "--profile",
    "combined",
    "--profile",
    "tools",
    "build",
    "app",
    "migrate",
    "backend-tests",
  ])
  await compose(["up", "-d", "--no-build", "postgres", "redis", "migrate"])
  await compose(["--profile","tools","run","--rm","migrate","node","dist/db/validate-constraints.js"])
  await compose(["--profile", "tools", "run", "--rm", "bootstrap"])
  await compose([
    "--profile",
    "tools",
    "run",
    "--rm",
    "-e",
    `SEED_ADMIN_PASSWORD=${secret()}`,
    "bootstrap",
  ])
  const admins = await compose(
    [
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "habib",
      "-d",
      settings.POSTGRES_DB,
      "-Atc",
      "SELECT COUNT(*) FROM public.\"user\" WHERE role = 'super_admin'",
    ],
    { capture: true }
  )
  assert.equal(admins, "1")
  await compose(["--profile", "tools", "run", "--rm", "backend-tests"])
  await compose(["--profile", "combined", "up", "-d", "--no-build"])
  await healthy("app")
  await browserChecks()
  await verifyAccessLogs("app")
  await compose([
    "exec",
    "-T",
    "--user",
    "1002",
    "app",
    "node",
    "-e",
    `(${verifyFrontendIsolationAndKill.toString()})()`,
  ])
  await pause(6000)
  await healthy("app")
  await browserChecks()
  await verifyAccessLogs("app")
  await compose(["restart", "app"])
  await healthy("app")
  await compose(["--profile", "tools", "run", "--rm", "migrate"])
  await compose([
    "--profile",
    "separate",
    "build",
    "api",
    "web",
    "proxy",
    "worker",
  ])
  await compose(["stop", "app"])
  await compose([
    "--profile",
    "separate",
    "up",
    "-d",
    "--no-build",
    "--scale",
    "api=2",
    "--scale",
    "web=2",
    "--scale",
    "worker=2",
  ])
  await healthy("proxy")
  await healthy("worker")
  await browserChecks()
  await verifyAccessLogs("proxy")
  const apiIds = (await compose(["ps", "-q", "api"], { capture: true }))
    .split("\n")
    .filter(Boolean)
  const webIds = (await compose(["ps", "-q", "web"], { capture: true }))
    .split("\n")
    .filter(Boolean)
  assert.equal(apiIds.length, 2)
  assert.equal(webIds.length, 2)
  for (const id of apiIds) {
    const logs = await run("docker", ["logs", id], { capture: true })
    const requests = logs.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })
    assert.ok(
      requests.some(
        (entry) =>
          entry?.event === "http.request" &&
          entry.method === "GET" &&
          entry.route === "/api/v1/employees" &&
          entry.status === 200
      ),
      "Each API replica must serve directory requests"
    )
  }
  console.log(
    "Docker verification passed: combined recovery, persistent bootstrap, TLS login, cookie revocation and two-replica routing."
  )
} catch (error) {
  await compose([
    "--profile",
    "combined",
    "--profile",
    "separate",
    "logs",
    "--tail",
    "50",
  ]).catch(() => {})
  throw error
} finally {
  await compose([
    "--profile",
    "combined",
    "--profile",
    "separate",
    "--profile",
    "tools",
    "down",
    "--volumes",
    "--remove-orphans",
  ]).catch((error) => console.error(error.message))
  await rm(scratch, { recursive: true, force: true })
}
