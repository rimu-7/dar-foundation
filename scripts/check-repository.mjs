import { execFileSync } from "node:child_process"
import { readFileSync, statSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { resolve } from "node:path"

const root = fileURLToPath(new URL("../", import.meta.url))
const errors = []
const git = (args, options = {}) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", ...options })
const list = (args) => git(args).split("\0").filter(Boolean)

// Check real paths and representative future paths without creating files.
const ignored = [
  ".env",
  ".env.docker",
  ".env.production",
  "frontend/.env.local",
  "backend/.env.production",
  "frontend/node_modules/example/index.js",
  "backend/node_modules/example/index.js",
  "frontend/.next/cache/example",
  "backend/dist/index.js",
  "frontend/next-env.d.ts",
  "frontend/tsconfig.tsbuildinfo",
  "frontend/.pnpm-store/example",
  "frontend/.turbo/example",
  "frontend/test-results/example.zip",
  "frontend/docker-test-results/example.zip",
  "frontend/playwright-report/index.html",
  "backend/coverage/example.json",
  ".local-backups/example.dump",
  "backend/backups/example.sql",
  "example.dump",
  "private.key",
]
const versioned = [
  "package.json",
  "README.md",
  "scripts/check-repository.mjs",
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
  "AGENTS.md",
  "frontend/AGENTS.md",
  ".env.docker.example",
  ".env.production.example",
  "frontend/.env.example",
  "backend/.env.example",
  "frontend/.env.production.example",
  "backend/.env.production.example",
  "frontend/package.json",
  "backend/package.json",
  "frontend/pnpm-lock.yaml",
  "backend/pnpm-lock.yaml",
  "frontend/app/page.tsx",
  "backend/src/index.ts",
  "backend/tests/account-policy.test.ts",
  "backend/drizzle/0000_lowly_skreet.sql",
  "backend/drizzle/meta/_journal.json",
  "backend/drizzle/meta/0000_snapshot.json",
  "Dockerfile",
  "frontend/Dockerfile",
  "backend/Dockerfile",
  "compose.production.yml",
  "deploy/smoke-test.mjs",
]
const paths = [...ignored, ...versioned]
const result = git(["check-ignore", "--no-index", "--stdin", "-z"], {
  input: paths.join("\0") + "\0",
})
const ignoredPaths = new Set(result.split("\0").filter(Boolean))
for (const path of ignored)
  if (!ignoredPaths.has(path))
    errors.push(`Generated/private path is not ignored: ${path}`)
for (const path of versioned)
  if (ignoredPaths.has(path))
    errors.push(`Required project file is ignored: ${path}`)

// Include tracked files even if someone force-added an ignored file previously.
for (const path of list([
  "ls-files",
  "--cached",
  "--ignored",
  "--exclude-standard",
  "-z",
])) {
  errors.push(
    `Ignored file is already tracked; remove it from the index: ${path}`
  )
}
const files = new Set(
  list(["ls-files", "--cached", "--others", "--exclude-standard", "-z"])
)
let checked = 0
for (const path of files) {
  const absolute = resolve(root, path)
  let stat
  try {
    stat = statSync(absolute)
  } catch {
    continue
  } // Expected deletions during the directory move.
  if (!stat.isFile()) continue
  checked++
  if (stat.size > 10 * 1024 * 1024) {
    errors.push(`File exceeds the 10 MiB repository limit: ${path}`)
    continue
  }
  const bytes = readFileSync(absolute)
  if (bytes.subarray(0, 8192).includes(0)) continue
  const content = bytes.toString("utf8")
  if (content.includes("\r\n"))
    errors.push(`Text file uses CRLF; convert it to LF: ${path}`)
  if (/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/.test(content))
    errors.push(`Private key content found: ${path}`)
  if (
    /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[0-9A-Z]{16}|sk_live_[0-9A-Za-z]{20,})\b/.test(
      content
    )
  ) {
    errors.push(
      `Possible live credential found; inspect and remove it: ${path}`
    )
  }
}
for (const args of [
  ["diff", "--check"],
  ["diff", "--cached", "--check"],
]) {
  try {
    git(args)
  } catch (error) {
    errors.push(String(error.stdout || error.message).trim())
  }
}
// Inspect committed-to-be content too, including files changed or removed after staging.
try {
  const stagedSecrets = git([
    "grep",
    "--cached",
    "-I",
    "-l",
    "-z",
    "-E",
    "-e",
    "-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----",
    "-e",
    "(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[0-9A-Z]{16}|sk_live_[A-Za-z0-9]{20,})",
    "--",
  ])
  for (const path of stagedSecrets.split("\0").filter(Boolean))
    errors.push(`Possible credential/private key in the Git index: ${path}`)
} catch (error) {
  if (error.status !== 1) throw error // Git grep uses 1 for no matches.
}
if (errors.length) {
  for (const error of errors) console.error(error)
  process.exitCode = 1
} else {
  console.log(
    `Repository check passed: ${checked} files; ignore rules, LF endings, file sizes, credential patterns, and Git whitespace checks are valid.`
  )
}
