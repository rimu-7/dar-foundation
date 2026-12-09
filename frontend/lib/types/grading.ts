import type { LetterGrade } from "@/lib/timezone"

export interface AutoRubricBreakdown {
  taskCompletionScore: number
  workQualityScore: number
  timelyReportingScore: number
  productivityScore: number
  disciplineTeamworkScore: number
  totalScore: number
  letterGrade: LetterGrade
  summary: string
}
