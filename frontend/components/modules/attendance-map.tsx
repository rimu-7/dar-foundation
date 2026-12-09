"use client"

import {
  EmployeeAvatar,
  EmployeeIdentity,
} from "@/components/employee-identity"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Map,
  MapControls,
  MapMarker,
  MapPopup,
  MarkerContent,
  MarkerTooltip,
  useMap,
} from "@/components/ui/map"
import { formatDurationMinutes, formatEatTime } from "@/lib/timezone"
import type { AttendanceMapRecord } from "@/lib/types/attendance"
import {
  Building2,
  Clock,
  Crosshair,
  MapPin,
  MapPinned,
  Maximize2,
  Navigation,
  UserCheck,
} from "lucide-react"
import * as React from "react"

export type { AttendanceMapRecord } from "@/lib/types/attendance"

interface PinPoint {
  record: AttendanceMapRecord
  lng: number
  lat: number
  renderLng: number
  renderLat: number
  areaLabel: string
  accuracy: number | null
  locationMode: string | null
}

function MapViewportController({
  pins,
  selectedPin,
  fitTrigger,
}: {
  pins: PinPoint[]
  selectedPin: PinPoint | null
  fitTrigger: number
}) {
  const { map, isLoaded } = useMap()

  React.useEffect(() => {
    if (!map) return
    const container = map.getContainer()
    if (!container || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      map.resize()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [map])

  React.useEffect(() => {
    if (!map || !isLoaded || !selectedPin) return
    map.flyTo({
      center: [selectedPin.renderLng, selectedPin.renderLat],
      zoom: Math.max(map.getZoom(), 14),
      offset: [0, 95],
      duration: 500,
    })
  }, [map, isLoaded, selectedPin])

  React.useEffect(() => {
    if (!map || !isLoaded || selectedPin || pins.length === 0) return

    if (pins.length === 1) {
      map.flyTo({
        center: [pins[0].renderLng, pins[0].renderLat],
        zoom: 13.5,
        duration: 500,
      })
      return
    }

    let minLng = pins[0].renderLng
    let maxLng = pins[0].renderLng
    let minLat = pins[0].renderLat
    let maxLat = pins[0].renderLat

    for (const p of pins) {
      if (p.renderLng < minLng) minLng = p.renderLng
      if (p.renderLng > maxLng) maxLng = p.renderLng
      if (p.renderLat < minLat) minLat = p.renderLat
      if (p.renderLat > maxLat) maxLat = p.renderLat
    }

    if (minLng === maxLng && minLat === maxLat) {
      map.flyTo({ center: [minLng, minLat], zoom: 13.5, duration: 500 })
      return
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: { top: 64, right: 60, bottom: 68, left: 48 },
        maxZoom: 14,
        duration: 500,
      }
    )
  }, [map, isLoaded, pins, fitTrigger, selectedPin])

  return null
}

export function AttendanceMap({
  records,
  selectedRecordId,
  onSelectRecord,
}: {
  records: AttendanceMapRecord[]
  selectedRecordId: string | null
  onSelectRecord: (id: string | null) => void
}) {
  const [pinMode, setPinMode] = React.useState<"in" | "out">("in")
  const [fitTrigger, setFitTrigger] = React.useState(0)

  const pins = React.useMemo<PinPoint[]>(() => {
    const rawList: Array<{
      record: AttendanceMapRecord
      lng: number
      lat: number
      areaLabel: string
      accuracy: number | null
      locationMode: string | null
    }> = []

    for (const record of records) {
      const rawLat = pinMode === "in" ? record.checkInLat : record.checkOutLat
      const rawLng = pinMode === "in" ? record.checkInLng : record.checkOutLng
      if (!rawLat || !rawLng) continue
      const lat = Number(rawLat)
      const lng = Number(rawLng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue

      const areaLabel =
        (pinMode === "in"
          ? record.checkInManualLocation
          : record.checkOutManualLocation) ||
        `${lat.toFixed(4)}, ${lng.toFixed(4)}`

      rawList.push({
        record,
        lng,
        lat,
        areaLabel,
        accuracy: pinMode === "in" ? record.checkInAccuracy : null,
        locationMode:
          pinMode === "in"
            ? record.checkInLocationMode
            : record.checkOutLocationMode,
      })
    }

    // Spread pins that share almost identical coordinates (~9m) on a small ring so every user dot stays visible and clickable
    const groups: Record<string, number[]> = {}
    rawList.forEach((item, idx) => {
      const key = `${item.lat.toFixed(4)}:${item.lng.toFixed(4)}`
      const bucket = groups[key] ?? []
      bucket.push(idx)
      groups[key] = bucket
    })

    return rawList.map((item, idx) => {
      const key = `${item.lat.toFixed(4)}:${item.lng.toFixed(4)}`
      const bucket = groups[key] ?? [idx]
      if (bucket.length === 1) {
        return {
          ...item,
          renderLat: item.lat,
          renderLng: item.lng,
        }
      }
      const posInGroup = bucket.indexOf(idx)
      const angle = (2 * Math.PI * posInGroup) / bucket.length
      const radiusDeg = 0.00014
      return {
        ...item,
        renderLat: item.lat + Math.sin(angle) * radiusDeg,
        renderLng: item.lng + Math.cos(angle) * radiusDeg,
      }
    })
  }, [records, pinMode])

  const selectedPin = React.useMemo(
    () => pins.find((p) => p.record.id === selectedRecordId) ?? null,
    [pins, selectedRecordId]
  )

  return (
    <Card className="overflow-hidden shadow-xs">
      <CardHeader className="gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPinned className="size-4 text-primary" />
              <span>Staff GPS Attendance Map</span>
            </CardTitle>
            <Badge variant="secondary">{pins.length} GPS pins</Badge>
          </div>
          <CardDescription>
            Click any marker to inspect the area name, check-in time, and GPS
            accuracy.
          </CardDescription>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          <div className="flex flex-1 rounded-lg border border-border bg-muted/30 p-0.5 sm:flex-none">
            <Button
              type="button"
              size="xs"
              className="flex-1 sm:flex-none"
              variant={pinMode === "in" ? "default" : "ghost"}
              onClick={() => {
                setPinMode("in")
                onSelectRecord(null)
              }}
            >
              <Navigation className="size-3" />
              <span>Check-In Pins</span>
            </Button>
            {records.some(
              (record) => record.checkOutLat && record.checkOutLng
            ) && (
              <Button
                type="button"
                size="xs"
                className="flex-1 sm:flex-none"
                variant={pinMode === "out" ? "default" : "ghost"}
                onClick={() => {
                  setPinMode("out")
                  onSelectRecord(null)
                }}
              >
                <Clock className="size-3" />
                <span>Check-Out Pins</span>
              </Button>
            )}
          </div>

          {pins.length > 0 && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                onSelectRecord(null)
                setFitTrigger((n) => n + 1)
              }}
            >
              <Maximize2 className="size-3" />
              <span>Fit All</span>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {pins.length === 0 ? (
          <div className="p-6">
            <Empty className="border border-border py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MapPin />
                </EmptyMedia>
                <EmptyTitle>
                  No {pinMode === "in" ? "Check-In" : "Check-Out"} GPS Pins
                  Match
                </EmptyTitle>
                <EmptyDescription>
                  Adjust your search or date filters above to inspect staff
                  check-in coordinates on the map.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <div className="relative h-[62dvh] max-h-[560px] min-h-[420px] w-full sm:h-[520px] sm:max-h-none md:h-[580px] lg:h-[640px] xl:h-[700px]">
            <Map center={[39.2803, -6.816]} zoom={11}>
              <MapControls
                position="top-right"
                showZoom
                showCompass
                showFullscreen
              />
              <MapViewportController
                pins={pins}
                selectedPin={selectedPin}
                fitTrigger={fitTrigger}
              />

              {pins.map((pin) => {
                const isSelected = pin.record.id === selectedRecordId
                const isLate = pin.record.status === "late"
                return (
                  <MapMarker
                    key={`${pinMode}:${pin.record.id}`}
                    longitude={pin.renderLng}
                    latitude={pin.renderLat}
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectRecord(isSelected ? null : pin.record.id)
                    }}
                  >
                    <MarkerContent>
                      <button
                        type="button"
                        aria-label={`Inspect ${pin.record.employeeName} (${pin.record.employeeCode}) at ${pin.areaLabel}`}
                        className={`relative flex size-9 items-center justify-center rounded-full border-2 border-background p-0.5 shadow-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                          isLate
                            ? "bg-destructive ring-2 ring-destructive/50"
                            : "bg-primary ring-2 ring-primary/40"
                        } ${isSelected ? "z-20 scale-125 ring-4 ring-primary/40" : "hover:scale-110"}`}
                      >
                        <EmployeeAvatar
                          name={pin.record.employeeName}
                          image={pin.record.employeeImage}
                          size="sm"
                          shape="circle"
                          className="size-full border-0"
                        />
                      </button>
                    </MarkerContent>

                    {!isSelected && (
                      <MarkerTooltip
                        offset={14}
                        className="max-w-64 px-2.5 py-2"
                      >
                        <div className="space-y-1.5 text-xs">
                          <EmployeeIdentity
                            name={pin.record.employeeName}
                            image={pin.record.employeeImage}
                            code={pin.record.employeeCode}
                            size="xs"
                            shape="circle"
                            className="[&_div]:text-background [&_div.text-muted-foreground]:text-background/75"
                          />
                          <div className="opacity-90">{pin.areaLabel}</div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] opacity-80">
                            <span className="capitalize">
                              {pin.record.status}
                              {pin.record.lateMinutes > 0
                                ? ` (+${pin.record.lateMinutes}m)`
                                : ""}
                            </span>
                            <span>
                              · In {formatEatTime(pin.record.checkInAt)}
                            </span>
                            {pin.accuracy != null && (
                              <span>· ±{pin.accuracy}m</span>
                            )}
                          </div>
                        </div>
                      </MarkerTooltip>
                    )}
                  </MapMarker>
                )
              })}

              {selectedPin && (
                <MapPopup
                  key={selectedPin.record.id}
                  longitude={selectedPin.renderLng}
                  latitude={selectedPin.renderLat}
                  onClose={() => onSelectRecord(null)}
                  closeButton
                  closeOnClick={false}
                  focusAfterOpen={false}
                  offset={14}
                  className="w-[min(18rem,calc(100vw-3rem))] max-w-none p-3.5"
                >
                  <div className="space-y-2.5 pr-4 text-xs">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {selectedPin.record.employeeCode}
                        </Badge>
                        <Badge
                          variant={
                            selectedPin.record.status === "late"
                              ? "destructive"
                              : "default"
                          }
                          className="capitalize"
                        >
                          {selectedPin.record.status}
                          {selectedPin.record.lateMinutes > 0
                            ? ` (+${selectedPin.record.lateMinutes}m)`
                            : ""}
                        </Badge>
                        <Badge variant="secondary">
                          {selectedPin.record.departmentCode}
                        </Badge>
                      </div>
                      <EmployeeIdentity
                        name={selectedPin.record.employeeName}
                        image={selectedPin.record.employeeImage}
                        size="md"
                        subtitle={selectedPin.record.employeeEmail}
                        href={`/employees/${selectedPin.record.employeeId}`}
                      />
                    </div>

                    {(selectedPin.record.departmentName ||
                      selectedPin.record.supervisorName ||
                      selectedPin.record.shiftName) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="size-3 shrink-0" />
                          <span>{selectedPin.record.departmentName}</span>
                        </span>
                        {selectedPin.record.supervisorName && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="size-3 shrink-0" />
                            <span>{selectedPin.record.supervisorName}</span>
                          </span>
                        )}
                        {selectedPin.record.shiftName && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3 shrink-0" />
                            <span>{selectedPin.record.shiftName}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="rounded-lg border border-border bg-muted/30 p-2">
                      <div className="flex items-start gap-1.5 font-medium text-foreground">
                        <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <span>{selectedPin.areaLabel}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[11px] text-muted-foreground">
                        <Crosshair className="size-3 shrink-0" />
                        <span>
                          {selectedPin.lat.toFixed(5)},{" "}
                          {selectedPin.lng.toFixed(5)}
                          {selectedPin.accuracy != null
                            ? ` · ±${selectedPin.accuracy}m`
                            : ""}
                        </span>
                        {selectedPin.locationMode && (
                          <span className="font-sans capitalize">
                            ({selectedPin.locationMode})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-muted-foreground">Date: </span>
                        <span className="font-mono font-medium">
                          {selectedPin.record.attendanceDate}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Worked: </span>
                        <span className="font-medium">
                          {formatDurationMinutes(
                            selectedPin.record.workedMinutes
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">In: </span>
                        <span className="font-medium">
                          {formatEatTime(selectedPin.record.checkInAt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Out: </span>
                        <span className="font-medium">
                          {formatEatTime(selectedPin.record.checkOutAt)}
                        </span>
                      </div>
                    </div>

                    {selectedPin.record.notes ? (
                      <div className="border-t border-border pt-1.5 text-[11px] text-muted-foreground">
                        Note: {selectedPin.record.notes}
                      </div>
                    ) : null}
                  </div>
                </MapPopup>
              )}
            </Map>

            <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-3 rounded-lg border border-border bg-card/95 px-2.5 py-1.5 text-[11px] shadow-xs">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-primary" />
                <span>On Time</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-destructive" />
                <span>Late Arrival</span>
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
