/** Audit metadata is privileged, but credentials never belong in presentation. */
export function redactMetadata(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[truncated]"
  if (typeof value === "string")
    return /(?:postgres(?:ql)?:\/\/|rediss?:\/\/|-----BEGIN .*PRIVATE KEY-----)/i.test(
      value
    )
      ? "[redacted]"
      : value
  if (value === null || typeof value === "boolean" || typeof value === "number")
    return value
  if (Array.isArray(value))
    return value.slice(0, 100).map((item) => redactMetadata(item, depth + 1))
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, 100)
        .map(([key, item]) => [
          key,
          /password|secret|token|authorization|cookie|credential|private.?key|database.?url|redis.?url|uploadthing/i.test(
            key
          )
            ? "[redacted]"
            : redactMetadata(item, depth + 1),
        ])
    )
  return null
}
