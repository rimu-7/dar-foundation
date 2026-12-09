import assert from "node:assert/strict"
import { after, test } from "node:test"
import {
  forgetJob,
  jobSnapshot,
  trackJob,
  trackedJobs,
} from "../lib/api/job-registry"

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage"
)
after(() => {
  if (originalWindow)
    Object.defineProperty(globalThis, "window", originalWindow)
  else Reflect.deleteProperty(globalThis, "window")
  if (originalStorage)
    Object.defineProperty(globalThis, "localStorage", originalStorage)
  else Reflect.deleteProperty(globalThis, "localStorage")
})

test("dismissing an in-memory job preserves other handles and storage recovery clears the fallback", () => {
  const values = new Map<string, string>()
  let deny = true
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: new EventTarget(),
  })
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (deny) throw new Error("Storage unavailable")
        values.set(key, value)
      },
    },
  })
  const scope = "job-fallback-account"
  trackJob("first-job", false, scope)
  trackJob("second-job", true, scope)
  forgetJob(scope, "first-job")
  assert.deepEqual(trackedJobs(jobSnapshot(scope)), [
    { id: "second-job", download: true },
  ])
  deny = false
  trackJob("third-job", false, scope)
  assert.deepEqual(trackedJobs(jobSnapshot(scope)), [
    { id: "second-job", download: true },
    { id: "third-job", download: false },
  ])
  // A new tab can now replace persisted state; a stale memory fallback must not mask it.
  values.set("dcf:jobs:v1:" + scope, "[]")
  assert.equal(jobSnapshot(scope), "[]")
})
