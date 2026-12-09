import { cachedQuery } from "./cache.js"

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

export async function resolveAreaName(
  lat: number,
  lng: number
): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const gridLat = lat.toFixed(3)
  const gridLng = lng.toFixed(3)

  const cached = await cachedQuery(
    {
      key: `geocode:${gridLat},${gridLng}`,
      tags: ["attendance"],
      ttlSeconds: 86_400,
    },
    async () => {
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          lat.toFixed(6)
        )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=16&addressdetails=1`

        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "DarCharityFoundationPortal/1.0 (https://attendance.darfoundation.online)",
            "Accept-Language": "en",
          },
          signal: AbortSignal.timeout(1800),
        })

        if (!res.ok) return null
        const data = (await res.json()) as {
          display_name?: string
          address?: NominatimAddress
        }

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
            return parts.join(", ").slice(0, 250)
          }
        }

        if (data.display_name) {
          return data.display_name.split(",").slice(0, 2).join(", ").trim()
        }
        return null
      } catch {
        return null
      }
    }
  )

  return cached.data
}
