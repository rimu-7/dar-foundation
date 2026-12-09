import assert from "node:assert/strict"
import { after, beforeEach, test } from "node:test"
import {
  clearLocalReportDraft,
  pushOutboxItem,
  readOutboxItems,
  removeOutboxItem,
  withReportSyncLock,
  savedReportHistory,
  writeLocalReportDraft,
} from "../lib/offline-draft"
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator"
)
const values = new Map<string, string>()
let deny = false
const storage = {
  get length() {
    return values.size
  },
  key: (index: number) => [...values.keys()][index] ?? null,
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (deny) throw new Error("Quota denied")
    values.set(key, value)
  },
  removeItem: (key: string) => values.delete(key),
}
beforeEach(() => {
  values.clear()
  deny = false
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage }),
  })
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      locks: {
        request: async (_name: string, task: () => Promise<void>) => task(),
      },
    },
  })
})
after(() => {
  if (originalWindow)
    Object.defineProperty(globalThis, "window", originalWindow)
  else Reflect.deleteProperty(globalThis, "window")
  if (originalNavigator)
    Object.defineProperty(globalThis, "navigator", originalNavigator)
})
const scope = "account-one:2026-12-06"
const item = {
  id: "operation-one",
  kind: "morning" as const,
  payload: {
    plannedActivities: "Original plan",
    morningWorkLocation: "Office",
    expectedReportDate: "2026-12-06",
  },
  queuedAt: "2026-12-06T06:00:00Z",
}
test("storage failures are explicit rather than claiming that work was safely saved", () => {
  deny = true
  assert.equal(
    writeLocalReportDraft(scope, { plannedActivities: "Unsaved" }),
    false
  )
  assert.equal(pushOutboxItem(scope, item), false)
})
test("an old acknowledgement cannot remove a newer draft or replacement queue item", () => {
  writeLocalReportDraft(scope, { plannedActivities: "Newer plan" })
  clearLocalReportDraft(scope, "morning", {
    plannedActivities: "Original plan",
  })
  assert.ok([...values.values()].some((value) => value.includes("Newer plan")))
  pushOutboxItem(scope, item)
  pushOutboxItem(scope, { ...item, id: "operation-two" })
  removeOutboxItem(scope, "operation-one")
  assert.equal(readOutboxItems(scope)[0]?.id, "operation-two")
  assert.deepEqual(readOutboxItems("other-account:2026-12-06"), [])
})
test("concurrent online events share a single synchronization operation", async () => {
  let calls = 0
  let release!: () => void
  const task = () => {
    calls++
    return new Promise<void>((resolve) => {
      release = resolve
    })
  }
  const one = withReportSyncLock(scope, task),
    two = withReportSyncLock(scope, task)
  assert.equal(calls, 1)
  release()
  await Promise.all([one, two])
})

test("manual submissions are not discarded while an automatic synchronization is in flight", async () => {
  let release!: () => void,
    manual = 0
  const automatic = withReportSyncLock(
    scope,
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
  )
  const submission = withReportSyncLock(
    scope,
    async () => {
      manual++
    },
    false
  )
  release()
  await Promise.all([automatic, submission])
  assert.equal(manual, 1)
})
test("previous office-date work stays recoverable and excludes other accounts", () => {
  pushOutboxItem(scope, item)
  pushOutboxItem("other-account:2026-12-06", { ...item, id: "other-operation" })
  const history = JSON.parse(savedReportHistory("account-one", "2026-12-07"))
  assert.equal(history.length, 1)
  assert.equal(history[0].date, "2026-12-06")
  assert.equal(history[0].outbox[0].payload.expectedReportDate, "2026-12-06")
  assert.equal(savedReportHistory("no-saved-work", "2026-12-07"), "[]")
})
