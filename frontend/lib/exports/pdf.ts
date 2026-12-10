"use client"

import { formatDurationMinutes, formatEatTime } from "@/lib/timezone"
import type { ExportAnalyticsPayload } from "@/lib/types/analytics"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
export type { ExportAnalyticsPayload } from "@/lib/types/analytics"

function capitalize(str: string) {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

export function exportAnalyticsToPdf(payload: ExportAnalyticsPayload) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" })
  const periodTitle = capitalize(payload.period)

  // Header band
  doc.setFillColor(6, 78, 59) // #064E3B Dark Green
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 64, "F")
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(16)
  doc.text(
    `Dar Charity Foundation — ${periodTitle} Attendance & Performance Report`,
    36,
    28
  )
  doc.setFontSize(10)
  doc.text(
    `darcharityfoundation.com.de  |  Period: ${payload.range.start} to ${payload.range.end} (EAT / UTC+3)`,
    36,
    47
  )

  doc.setTextColor(15, 23, 42)
  doc.setFontSize(10)
  doc.text(
    `Staff in Scope: ${payload.summary.employeeCount}   |   Attendance Entries: ${payload.summary.attendanceCount}   |   Late Arrivals: ${payload.summary.lateCount}   |   Hours Worked: ${formatDurationMinutes(payload.summary.totalWorkedMinutes)}   |   Reports: ${payload.summary.reportsCount}   |   Avg Grade: ${payload.summary.avgScore}/100`,
    36,
    86
  )

  autoTable(doc, {
    startY: 102,
    head: [
      [
        "Code",
        "Employee",
        "Date",
        "Status",
        "Check-In",
        "Check-Out",
        "Late",
        "Worked",
        "Location",
      ],
    ],
    body: payload.attendanceLogs.map((row) => [
      row.employeeCode,
      row.employeeName,
      row.attendanceDate,
      row.status.toUpperCase(),
      formatEatTime(row.checkInAt),
      formatEatTime(row.checkOutAt),
      row.lateMinutes > 0 ? `${row.lateMinutes}m` : "0m",
      formatDurationMinutes(row.workedMinutes),
      row.locationLabel,
    ]),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [6, 78, 59], textColor: [255, 255, 255] },
    margin: { left: 36, right: 36 },
  })

  const afterAttendanceY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 220

  if (payload.performanceGrades.length > 0) {
    doc.setFontSize(11)
    doc.text(
      "Performance Evaluations (100-Point Rubric)",
      36,
      afterAttendanceY + 24
    )
    autoTable(doc, {
      startY: afterAttendanceY + 32,
      head: [
        [
          "Code",
          "Employee",
          "Date",
          "Tasks (40)",
          "Quality (25)",
          "Reporting (15)",
          "Productivity (10)",
          "Discipline (10)",
          "Total",
          "Grade",
          "Remarks",
        ],
      ],
      body: payload.performanceGrades.map((g) => [
        g.employeeCode,
        g.employeeName,
        g.evaluationDate,
        g.taskCompletionScore,
        g.workQualityScore,
        g.timelyReportingScore,
        g.productivityScore,
        g.disciplineTeamworkScore,
        `${g.totalScore}/100`,
        (g.isAutoCalculated ? "Provisional " : "Reviewed ") + g.letterGrade,
        g.remarks ?? "—",
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [6, 78, 59], textColor: [255, 255, 255] },
      margin: { left: 36, right: 36 },
    })
  }

  doc.save(
    `dar-charity-${payload.period}-report-${payload.range.start}-to-${payload.range.end}.pdf`
  )
}
