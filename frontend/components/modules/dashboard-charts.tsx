"use client"

import type { DashboardData } from "@/lib/types/portal"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Badge } from "@/components/ui/badge"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts"
import { Activity, Award, BarChart3, PieChart as PieIcon } from "lucide-react"

const attendancePieConfig = {
  onTime: { label: "On Time", color: "hsl(152 69% 40%)" },
  late: { label: "Late", color: "hsl(38 92% 50%)" },
  absent: { label: "Absent", color: "hsl(350 84% 58%)" },
} satisfies ChartConfig

const opsBarConfig = {
  value: { label: "Staff Count", color: "hsl(217 91% 60%)" },
} satisfies ChartConfig

const scoreBarConfig = {
  score: { label: "Avg Score", color: "hsl(152 69% 40%)" },
} satisfies ChartConfig

const employeePieConfig = {
  onTime: { label: "On Time", color: "hsl(152 69% 40%)" },
  late: { label: "Late / Other", color: "hsl(38 92% 50%)" },
  score: { label: "Score", color: "hsl(217 91% 60%)" },
  remaining: { label: "Remaining", color: "hsl(215 16% 85%)" },
} satisfies ChartConfig

export function DashboardExecutiveCharts({ data }: { data: DashboardData }) {
  const { kpis, todayEat } = data
  const total = Math.max(0, kpis.totalEmployees)
  const onTimeCount = Math.max(0, kpis.presentToday - kpis.lateArrivals)
  const lateCount = Math.max(0, kpis.lateArrivals)
  const absentCount = Math.max(0, kpis.absentToday)
  const attendanceRate =
    total > 0 ? Math.round((kpis.presentToday / total) * 100) : 0

  const pieData = [
    {
      key: "onTime",
      name: "On Time",
      value: onTimeCount,
      fill: "hsl(152 69% 40%)",
    },
    {
      key: "late",
      name: "Late",
      value: lateCount,
      fill: "hsl(38 92% 50%)",
    },
    {
      key: "absent",
      name: "Absent",
      value: absentCount,
      fill: "hsl(350 84% 58%)",
    },
  ]
  const hasPieData = pieData.some((item) => item.value > 0)

  const reportsSubmitted = Math.max(0, kpis.presentToday - kpis.pendingReports)
  const opsData = [
    {
      metric: "Present",
      value: kpis.presentToday,
      fill: "hsl(152 69% 40%)",
    },
    {
      metric: "Checked Out",
      value: kpis.checkedOutToday,
      fill: "hsl(217 91% 60%)",
    },
    {
      metric: "Reports Done",
      value: reportsSubmitted,
      fill: "hsl(199 89% 48%)",
    },
    {
      metric: "Pending Rep.",
      value: kpis.pendingReports,
      fill: "hsl(38 92% 50%)",
    },
    {
      metric: "To Grade",
      value: kpis.awaitingGrading,
      fill: "hsl(262 83% 58%)",
    },
  ]

  const combinedScores = [
    ...data.topPerformers.slice(0, 4),
    ...data.attentionNeeded
      .filter(
        (item) =>
          !data.topPerformers
            .slice(0, 4)
            .some((top) => top.employeeId === item.employeeId)
      )
      .slice(0, 2),
  ]
    .sort((a, b) => b.avgScore - a.avgScore)
    .map((emp) => ({
      name:
        emp.name.split(" ")[0] ||
        emp.employeeCode,
      fullName: emp.name,
      score: Math.round(emp.avgScore),
      grade: emp.avgLetterGrade,
      fill:
        emp.avgScore >= 85
          ? "hsl(152 69% 40%)"
          : emp.avgScore >= 70
            ? "hsl(217 91% 60%)"
            : "hsl(38 92% 50%)",
    }))

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* 1. Attendance Breakdown Donut */}
      <Card className="overflow-hidden border-border/80 shadow-xs">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <PieIcon className="size-4 text-primary" />
                <span>Attendance Breakdown</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Live split for {todayEat} (EAT)
              </CardDescription>
            </div>
            <Badge variant="secondary" className="tabular-nums">
              {attendanceRate}% Present
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {hasPieData ? (
            <div className="flex flex-col items-center">
              <ChartContainer
                config={attendancePieConfig}
                className="mx-auto aspect-square max-h-[210px] w-full"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={58}
                    outerRadius={84}
                    strokeWidth={3}
                    paddingAngle={2}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={entry.fill} />
                    ))}
                    <Label
                      content={({ viewBox }) => {
                        if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                          return (
                            <text
                              x={viewBox.cx}
                              y={viewBox.cy}
                              textAnchor="middle"
                              dominantBaseline="middle"
                            >
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) - 4}
                                className="fill-foreground text-2xl font-bold tabular-nums"
                              >
                                {attendanceRate}%
                              </tspan>
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) + 16}
                                className="fill-muted-foreground text-[11px]"
                              >
                                {kpis.presentToday}/{total} active
                              </tspan>
                            </text>
                          )
                        }
                        return null
                      }}
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="mt-2 grid w-full grid-cols-3 gap-2 border-t border-border/60 pt-3 text-center">
                {pieData.map((item) => (
                  <div key={item.key} className="space-y-0.5">
                    <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                      <span
                        className="inline-block size-2 rounded-full"
                        style={{ backgroundColor: item.fill }}
                      />
                      <span>{item.name}</span>
                    </div>
                    <div className="text-sm font-semibold tabular-nums">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex h-[240px] items-center justify-center text-xs text-muted-foreground">
              No attendance data recorded yet today.
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Daily Operations Funnel Bar Chart */}
      <Card className="overflow-hidden border-border/80 shadow-xs">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <BarChart3 className="size-4 text-primary" />
                <span>Daily Operations Funnel</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Check-ins, sign-outs, reports &amp; grading queue
              </CardDescription>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {kpis.checkedOutToday} out
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          <ChartContainer config={opsBarConfig} className="h-[245px] w-full">
            <BarChart
              data={opsData}
              margin={{ top: 10, right: 8, left: -20, bottom: 4 }}
            >
              <CartesianGrid
                vertical={false}
                strokeDasharray="3 3"
                className="stroke-border/60"
              />
              <XAxis
                dataKey="metric"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                fontSize={11}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />
              <ChartTooltip
                cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                content={<ChartTooltipContent hideLabel />}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={36}>
                {opsData.map((entry) => (
                  <Cell key={entry.metric} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* 3. Team Performance Score Chart */}
      <Card className="overflow-hidden border-border/80 shadow-xs">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Award className="size-4 text-primary" />
                <span>Performance Snapshot</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Average evaluation scores (0–100)
              </CardDescription>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {combinedScores.length} rated
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          {combinedScores.length > 0 ? (
            <ChartContainer
              config={scoreBarConfig}
              className="h-[245px] w-full"
            >
              <BarChart
                data={combinedScores}
                layout="vertical"
                margin={{ top: 6, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  horizontal={false}
                  strokeDasharray="3 3"
                  className="stroke-border/60"
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  tickLine={false}
                  axisLine={false}
                  width={68}
                  fontSize={11}
                />
                <ChartTooltip
                  cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                  content={<ChartTooltipContent hideLabel />}
                />
                <Bar dataKey="score" radius={[0, 6, 6, 0]} barSize={20}>
                  {combinedScores.map((entry) => (
                    <Cell key={entry.fullName} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          ) : (
            <div className="flex h-[245px] flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
              <Activity className="size-5 opacity-60" />
              <span>
                Scores will appear here as soon as daily evaluations are graded.
              </span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function EmployeePersonalCharts({ data }: { data: DashboardData }) {
  const onTime = Math.min(100, Math.max(0, data.personalSummary.monthOnTimeRate))
  const late = Math.max(0, 100 - onTime)
  const latestScore = Math.min(
    100,
    Math.max(0, Number(data.personalSummary.latestScore ?? 0))
  )

  const punctualityData = [
    { name: "On Time", value: onTime || 1, fill: "hsl(152 69% 40%)" },
    { name: "Late", value: late, fill: "hsl(38 92% 50%)" },
  ]
  const scoreData = [
    {
      name: "Score",
      value: latestScore,
      fill:
        latestScore >= 85
          ? "hsl(152 69% 40%)"
          : latestScore >= 70
            ? "hsl(217 91% 60%)"
            : "hsl(38 92% 50%)",
    },
    {
      name: "Remaining",
      value: Math.max(0, 100 - latestScore),
      fill: "hsl(215 16% 88%)",
    },
  ]

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <PieIcon className="size-4 text-primary" />
            <span>Monthly Punctuality</span>
          </CardTitle>
          <CardDescription className="text-xs">
            On-time check-in percentage this month
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer
            config={employeePieConfig}
            className="mx-auto aspect-square max-h-[190px] w-full"
          >
            <PieChart>
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel />}
              />
              <Pie
                data={punctualityData}
                dataKey="value"
                nameKey="name"
                innerRadius={54}
                outerRadius={78}
                strokeWidth={2}
              >
                {punctualityData.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
                <Label
                  content={({ viewBox }) => {
                    if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                      return (
                        <text
                          x={viewBox.cx}
                          y={viewBox.cy}
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy ?? 0) - 3}
                            className="fill-foreground text-2xl font-bold tabular-nums"
                          >
                            {onTime}%
                          </tspan>
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy ?? 0) + 15}
                            className="fill-muted-foreground text-[11px]"
                          >
                            On-Time Rate
                          </tspan>
                        </text>
                      )
                    }
                    return null
                  }}
                />
              </Pie>
            </PieChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Award className="size-4 text-primary" />
            <span>Latest Evaluation Score</span>
          </CardTitle>
          <CardDescription className="text-xs">
            {data.personalSummary.latestGradeIsProvisional
              ? "Provisional score · awaiting supervisor sign-off"
              : "Latest graded performance score"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer
            config={employeePieConfig}
            className="mx-auto aspect-square max-h-[190px] w-full"
          >
            <PieChart>
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel />}
              />
              <Pie
                data={scoreData}
                dataKey="value"
                nameKey="name"
                innerRadius={54}
                outerRadius={78}
                startAngle={90}
                endAngle={-270}
                strokeWidth={2}
              >
                {scoreData.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
                <Label
                  content={({ viewBox }) => {
                    if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                      return (
                        <text
                          x={viewBox.cx}
                          y={viewBox.cy}
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy ?? 0) - 3}
                            className="fill-foreground text-2xl font-bold tabular-nums"
                          >
                            {data.personalSummary.latestGrade ?? "—"}
                          </tspan>
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy ?? 0) + 15}
                            className="fill-muted-foreground text-[11px] tabular-nums"
                          >
                            {latestScore}/100
                          </tspan>
                        </text>
                      )
                    }
                    return null
                  }}
                />
              </Pie>
            </PieChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </div>
  )
}
