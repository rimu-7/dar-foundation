import { stat } from "node:fs/promises"
try {
  if (Date.now() - (await stat("/tmp/worker-heartbeat")).mtimeMs > 90000)
    throw new Error("Worker heartbeat expired")
  await Promise.all(
    [
      "http://127.0.0.1:3000/login",
      "http://127.0.0.1:4000/health",
      "http://127.0.0.1:8080/healthz",
    ].map(async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
      await response.body?.cancel()
      if (!response.ok) throw new Error(`${url}: ${response.status}`)
    })
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
