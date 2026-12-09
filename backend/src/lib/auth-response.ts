export function isBrowserRequest(request: Request) {
  return ["origin", "referer", "sec-fetch-site", "sec-fetch-mode"].some(
    (name) => request.headers.has(name)
  )
}

/** Web clients authenticate with HttpOnly cookies. Native clients retain signed bearer issuance. */
export async function browserAuthResponse(
  request: Request,
  response: Response
): Promise<Response> {
  if (!isBrowserRequest(request)) return response
  const headers = new Headers(response.headers)
  headers.delete("set-auth-token")
  headers.delete("content-length")
  headers.set("Cache-Control", "private, no-store")
  if (response.status >= 500)
    return new Response(
      JSON.stringify({
        error: "Unable to complete authentication. Please try again.",
      }),
      { status: response.status, headers }
    )
  if (!response.headers.get("content-type")?.includes("application/json"))
    return new Response(response.body, { status: response.status, headers })
  const value: unknown = await response.json()
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const safe = { ...value } as Record<string, unknown>
    delete safe.token
    if (
      safe.session &&
      typeof safe.session === "object" &&
      !Array.isArray(safe.session)
    ) {
      safe.session = { ...safe.session } as Record<string, unknown>
      delete (safe.session as Record<string, unknown>).token
    }
    return new Response(JSON.stringify(safe), {
      status: response.status,
      headers,
    })
  }
  return new Response(JSON.stringify(value), {
    status: response.status,
    headers,
  })
}
