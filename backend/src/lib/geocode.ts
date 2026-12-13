import { getRedis } from "./redis.js"

interface NominatimAddress {
  suburb?: string
  neighbourhood?: string
  quarter?: string
  city_district?: string
  village?: string
  town?: string
  road?: string
  city?: string
  municipality?: string
  state_district?: string
  state?: string
  country?: string
}

const GEOCODE_CACHE_PREFIX = "dcf:v1:geocode:"
const GEOCODE_TTL_SECONDS = 86_400
const inFlightGeocode = new Map<string, Promise<string | null>>()

export async function resolveAreaName(
  lat: number,
  lng: number
): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const gridKey = `${lat.toFixed(3)},${lng.toFixed(3)}`
  const redisKey = `${GEOCODE_CACHE_PREFIX}${gridKey}`

  try {
    const cached = await getRedis().get(redisKey)
    if (cached) return cached
  } catch {
    /* Redis unavailable; fall through to live lookup. */
  }

  const pending = inFlightGeocode.get(gridKey)
  if (pending) return pending

  const work = (async (): Promise<string | null> => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=16&addressdetails=1`

      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "DarCharityFoundationPortal/1.0 (https://darcharityfoundation.com.de)",
          "Accept-Language": "en",
        },
        signal: AbortSignal.timeout(1800),
      })

      if (!res.ok) return null
      const data = (await res.json()) as {
        display_name?: string
        address?: NominatimAddress
      }

      let resolved: string | null = null
      const addr = data.address
      if (addr) {
        const locality =
          addr.suburb ||
          addr.neighbourhood ||
          addr.quarter ||
          addr.city_district ||
          addr.village ||
          addr.town ||
          addr.road
        const city =
          addr.city || addr.municipality || addr.state_district || addr.state

        const parts = [locality, city].filter(
          (part, idx, arr): part is string =>
            Boolean(part) && arr.indexOf(part) === idx
        )
        if (parts.length > 0) {
          resolved = parts.join(", ").slice(0, 250)
        }
      }

      if (!resolved && data.display_name) {
        resolved = data.display_name.split(",").slice(0, 2).join(", ").trim()
      }

      if (resolved) {
        void getRedis()
          .set(redisKey, resolved, "EX", GEOCODE_TTL_SECONDS)
          .catch(() => {})
      }

      return resolved
    } catch {
      return null
    } finally {
      inFlightGeocode.delete(gridKey)
    }
  })()

  inFlightGeocode.set(gridKey, work)
  return work
}
