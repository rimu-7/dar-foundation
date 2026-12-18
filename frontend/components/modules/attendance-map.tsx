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
import { Input } from "@/components/ui/input"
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
  Calendar,
  Clock,
  Crosshair,
  MapPin,
  MapPinned,
  Maximize2,
  Navigation,
  Search,
  UserCheck,
  Users,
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
  const [listFilter, setListFilter] = React.useState<"all" | "gps" | "manual">(
    "all"
  )
  const [listSearch, setListSearch] = React.useState("")
  const [fitTrigger, setFitTrigger] = React.useState(0)

  const checkInPinCount = React.useMemo(
    () =>
      records.filter(
        (r) =>
          r.checkInLat &&
          r.checkInLng &&
          Number.isFinite(Number(r.checkInLat)) &&
          Number.isFinite(Number(r.checkInLng))
      ).length,
    [records]
  )

  const checkOutPinCount = React.useMemo(
    () =>
      records.filter(
        (r) =>
          r.checkOutLat &&
          r.checkOutLng &&
          Number.isFinite(Number(r.checkOutLat)) &&
          Number.isFinite(Number(r.checkOutLng))
      ).length,
    [records]
  )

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

  const pinIdSet = React.useMemo(
    () => new Set(pins.map((p) => p.record.id)),
    [pins]
  )

  const manualRecordsCount = React.useMemo(
    () =>
      records.filter((r) => {
        const hasIn =
          r.checkInLat &&
          r.checkInLng &&
          Number.isFinite(Number(r.checkInLat)) &&
          Number.isFinite(Number(r.checkInLng))
        const hasOut =
          r.checkOutLat &&
          r.checkOutLng &&
          Number.isFinite(Number(r.checkOutLat)) &&
          Number.isFinite(Number(r.checkOutLng))
        return !hasIn && !hasOut
      }).length,
    [records]
  )

  const directoryRecords = React.useMemo(() => {
    const q = listSearch.trim().toLowerCase()
    return records.filter((r) => {
      const hasAnyGps = Boolean(
        (r.checkInLat && r.checkInLng) || (r.checkOutLat && r.checkOutLng)
      )
      if (listFilter === "gps" && !hasAnyGps) return false
      if (listFilter === "manual" && hasAnyGps) return false
      if (q) {
        const matches =
          r.employeeName.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.departmentName.toLowerCase().includes(q) ||
          r.attendanceDate.includes(q) ||
          (r.checkInManualLocation ?? "").toLowerCase().includes(q) ||
          (r.checkOutManualLocation ?? "").toLowerCase().includes(q)
        if (!matches) return false
      }
      return true
    })
  }, [records, listFilter, listSearch])

  return (
    <Card className="overflow-hidden shadow-xs">
      <CardHeader className="gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPinned className="size-4 text-primary" />
              <span>Staff Locations &amp; GPS Map</span>
            </CardTitle>
            <Badge variant="secondary">{records.length} staff logs</Badge>
            <Badge variant="outline">{pins.length} GPS pins</Badge>
            {manualRecordsCount > 0 && (
              <Badge variant="outline">
                {manualRecordsCount} manual area
              </Badge>
            )}
          </div>
          <CardDescription>
            View every employee&apos;s location across selected dates. Click any
            staff member or map marker to inspect area, time, and GPS accuracy.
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
              <span>Check-In ({checkInPinCount})</span>
            </Button>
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
              <span>Check-Out ({checkOutPinCount})</span>
            </Button>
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
        {records.length === 0 ? (
          <div className="p-6">
            <Empty className="border border-border py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MapPin />
                </EmptyMedia>
                <EmptyTitle>No Staff Locations Match</EmptyTitle>
                <EmptyDescription>
                  Adjust your date range, employee, or department filters above
                  to inspect staff locations.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[1fr_340px]">
            <div className="relative h-[52dvh] max-h-[560px] min-h-[380px] w-full sm:h-[500px] sm:max-h-none md:h-[560px] lg:h-[600px]">
              {pins.length === 0 ? (
                <div className="flex h-full items-center justify-center p-6">
                  <Empty className="border border-border py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <MapPin />
                      </EmptyMedia>
                      <EmptyTitle>
                        No {pinMode === "in" ? "Check-In" : "Check-Out"} GPS
                        Pins
                      </EmptyTitle>
                      <EmptyDescription>
                        {records.length} staff location
                        {records.length === 1 ? "" : "s"} recorded via manual
                        area (shown in the list) or switch between Check-In and
                        Check-Out pins above.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </div>
              ) : (
                <>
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
                            <span className="font-mono">
                              {pin.record.attendanceDate}
                            </span>
                            <span className="capitalize">
                              · {pin.record.status}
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
                </>
              )}
            </div>

            <div className="flex max-h-[420px] flex-col border-t border-border bg-muted/15 lg:max-h-[600px] lg:border-t-0 lg:border-l">
              <div className="space-y-2 border-b border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Users className="size-3.5 text-primary" />
                    <span>All Staff Locations ({directoryRecords.length})</span>
                  </span>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Filter name, area, date..."
                    className="h-8 bg-background pl-8 text-xs"
                  />
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      ["all", `All (${records.length})`],
                      ["gps", `GPS (${records.length - manualRecordsCount})`],
                      ["manual", `Manual (${manualRecordsCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setListFilter(key)}
                      className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        listFilter === key
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 divide-y divide-border overflow-y-auto">
                {directoryRecords.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No staff locations match this filter.
                  </div>
                ) : (
                  directoryRecords.map((rec) => {
                    const hasCheckInGps = Boolean(
                      rec.checkInLat && rec.checkInLng
                    )
                    const hasCheckOutGps = Boolean(
                      rec.checkOutLat && rec.checkOutLng
                    )
                    const isPinnedInCurrentMode = pinIdSet.has(rec.id)
                    const isSelected = rec.id === selectedRecordId
                    const locationText =
                      (pinMode === "out"
                        ? rec.checkOutManualLocation ||
                          (rec.checkOutLat && rec.checkOutLng
                            ? `${Number(rec.checkOutLat).toFixed(4)}, ${Number(rec.checkOutLng).toFixed(4)}`
                            : null)
                        : null) ||
                      rec.checkInManualLocation ||
                      (rec.checkInLat && rec.checkInLng
                        ? `${Number(rec.checkInLat).toFixed(4)}, ${Number(rec.checkInLng).toFixed(4)}`
                        : "Manual / Unspecified")

                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => {
                          if (!isPinnedInCurrentMode) {
                            if (pinMode === "in" && hasCheckOutGps) {
                              setPinMode("out")
                            } else if (pinMode === "out" && hasCheckInGps) {
                              setPinMode("in")
                            }
                          }
                          if (hasCheckInGps || hasCheckOutGps) {
                            onSelectRecord(isSelected ? null : rec.id)
                          }
                        }}
                        className={`flex w-full items-start gap-2.5 p-3 text-left transition-colors ${
                          isSelected
                            ? "bg-primary/10"
                            : "hover:bg-muted/50"
                        } ${!hasCheckInGps && !hasCheckOutGps ? "cursor-default" : ""}`}
                      >
                        <EmployeeAvatar
                          name={rec.employeeName}
                          image={rec.employeeImage}
                          size="sm"
                          shape="circle"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-semibold text-foreground">
                              {rec.employeeName}
                            </span>
                            <Badge
                              variant={
                                hasCheckInGps || hasCheckOutGps
                                  ? "secondary"
                                  : "outline"
                              }
                              className="shrink-0 text-[10px]"
                            >
                              {hasCheckInGps || hasCheckOutGps
                                ? "GPS"
                                : "Manual"}
                            </Badge>
                          </div>
                          <div className="flex items-start gap-1 text-[11px] text-foreground/85">
                            <MapPin className="mt-0.5 size-3 shrink-0 text-primary" />
                            <span className="line-clamp-2 break-words">
                              {locationText}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
                            <span className="inline-flex items-center gap-0.5 font-mono">
                              <Calendar className="size-2.5" />
                              {rec.attendanceDate}
                            </span>
                            <span>In {formatEatTime(rec.checkInAt)}</span>
                            {rec.checkOutAt && (
                              <span>· Out {formatEatTime(rec.checkOutAt)}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
