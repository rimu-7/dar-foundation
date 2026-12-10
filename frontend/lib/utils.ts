import { nanoid } from "nanoid"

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
 * Generates a URL-safe NanoID that works identically on HTTPS, localhost, and plain HTTP origins.
 */
export function generateId(size = 21): string {
  return nanoid(size)
}

export const generateUuid = generateId
