export type PageSearch = Record<string, string | string[] | undefined>
export type PageProps = { searchParams: Promise<PageSearch> }

export function pageSearch(input: PageSearch): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(input)) {
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined) params.set(key, first)
  }
  return params
}

export function apiPath(path: string, params: URLSearchParams): string {
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

export function modulePath(pathname: string, params: URLSearchParams) {
  return apiPath(pathname, params)
}

export function authCookieHeader(
  cookies: Array<{ name: string; value: string }>
): string {
  return cookies
    .filter(({ name }) => /^(?:__Secure-)?dar_auth\.session_token$/.test(name))
    .map(
      ({ name, value }) => `${name}=${encodeURIComponent(decodeCookie(value))}`
    )
    .join("; ")
}
function decodeCookie(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
