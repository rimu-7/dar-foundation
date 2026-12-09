export function safeReturnPath(value: string | null): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    Array.from(value).some((char) => char.charCodeAt(0) <= 32)
  )
    return "/dashboard"
  const path = new URL(value, "https://portal.invalid")
  if (
    path.origin !== "https://portal.invalid" ||
    ["/login", "/change-password"].includes(path.pathname)
  )
    return "/dashboard"
  return value
}
