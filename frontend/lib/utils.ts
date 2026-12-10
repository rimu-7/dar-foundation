export { cn } from "cn"

/**
 * Normalizes a contact phone number into a safe `sms:` URI targeting iMessage / Android Messages.
 */
export function toSmsHref(phone: string | null | undefined): string | null {
  if (!phone) return null
  const sanitized = phone.trim().replace(/(?!^\+)[^\d]/g, "")
  return /\d/.test(sanitized) ? `sms:${sanitized}` : null
}

/**
 * Generates a RFC 4122 v4 UUID safely in both HTTPS/localhost secure contexts
 * and plain HTTP raw-IP origins where `crypto.randomUUID` is unavailable.
 */
export function generateUuid(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID()
  }
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16)
    globalThis.crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    )
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-${Math.random().toString(16).slice(2, 14)}`
}
