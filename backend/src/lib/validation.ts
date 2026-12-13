import { z } from "zod"
import { HTTPException } from "hono/http-exception"

export const calendarDate = z.iso
  .date()
  .refine((value) => /^[1-9]/.test(value), "Use a year between 1000 and 9999")
export const boundedPage = z.coerce.number().finite().int().min(1).max(1000000)
export const boundedSearch = z.string().trim().max(100)

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^0\.0\.0\.0$/,
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
]

export function isSafeHttpsUrl(value: string): boolean {
  if (!value || value.length > 2048) return false
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== "https:") return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    if (!host || PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export const safeHttpsUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeHttpsUrl, "Use a valid public HTTPS URL.")
export const querySchema = z
  .object({
    recipientPage: boundedPage.optional(),
    page: boundedPage.optional(),
    pageSize: z.coerce.number().finite().int().min(1).max(1000).optional(),
    attendancePage: boundedPage.optional(),
    reportPage: boundedPage.optional(),
    gradePage: boundedPage.optional(),
    date: calendarDate.optional(),
    day: calendarDate.optional(),
    search: boundedSearch.optional(),
    q: boundedSearch.optional(),
    directorySearch: boundedSearch.optional(),
    period: z
      .union([
        z.enum(["daily", "weekly", "monthly", "latest"]),
        z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
      ])
      .optional(),
    dailyMonth: z
      .string()
      .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
      .optional(),
  })
  .passthrough()
export function validateQuery(query: Record<string, string>) {
  const result = querySchema.safeParse(query)
  if (!result.success)
    throw new HTTPException(400, {
      message: result.error.issues[0]?.message ?? "Invalid query parameters",
    })
}
