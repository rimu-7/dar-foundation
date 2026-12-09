import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import { format, resolveConfig } from "prettier"
const root = path.resolve(import.meta.dirname, "..")
const configPath = path.join(root, "tsconfig.json")
const config = ts.readConfigFile(configPath, ts.sys.readFile)
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const definitions = [
  ["dashboard", "portal", "DashboardData"],
  ["employees", "portal", "EmployeesData"],
  ["shifts", "portal", "ShiftsData"],
  ["attendance", "portal", "AttendanceData"],
  ["reports/daily", "portal", "DailyReportsData"],
  ["grading", "portal", "GradingData"],
  ["rankings", "portal", "RankingsData"],
  ["analytics", "portal", "AnalyticsData"],
  ["tasks", "tasks", "TasksPagePayload"],
  ["leave", "leave", "LeavePagePayload"],
  ["audit", "audit", "AuditPageData"],
  ["employeeDetail", "employee-detail", "EmployeeDetailResponse"],
  ["session", "session", "PortalSession"],
]
const roots = [
  ...new Set(
    definitions.map(([, file]) => path.join(root, "lib/types", file + ".ts"))
  ),
]
const program = ts.createProgram(roots, parsed.options)
const checker = program.getTypeChecker()
function schema(type, depth = 0) {
  if (depth > 35) throw new Error("Recursive transport contract")
  const flag = ts.TypeFlags
  if (type.flags & flag.StringLiteral)
    return "z.literal(" + JSON.stringify(type.value) + ")"
  if (type.flags & flag.NumberLiteral) return "z.literal(" + type.value + ")"
  if (type.flags & flag.BooleanLiteral)
    return "z.literal(" + type.intrinsicName + ")"
  if (type.flags & flag.String) return "z.string()"
  if (type.flags & flag.Number) return "z.number().finite()"
  if (type.flags & flag.Boolean) return "z.boolean()"
  if (type.flags & flag.Null) return "z.null()"
  if (type.flags & flag.Undefined) return "z.undefined()"
  if (type.flags & flag.Never) return "z.never()"
  if (type.isUnion()) {
    const parts = [...new Set(type.types.map((t) => schema(t, depth + 1)))]
    return parts.length === 1 ? parts[0] : "z.union([" + parts.join(",") + "])"
  }
  if (checker.isArrayType(type))
    return (
      "z.array(" + schema(checker.getTypeArguments(type)[0], depth + 1) + ")"
    )
  if (type.getSymbol()?.getName() === "Date")
    return "z.iso.datetime({ offset: true })"
  if (type.flags & (flag.Any | flag.Unknown))
    throw new Error(
      "Transport contracts must be explicit: " + checker.typeToString(type)
    )
  const properties = checker.getPropertiesOfType(type)
  if (properties.length)
    return (
      "z.object({" +
      properties
        .map((property) => {
          const declaration =
            property.valueDeclaration ?? property.declarations?.[0]
          const value = checker.getTypeOfSymbolAtLocation(
            property,
            declaration ?? program.getSourceFile(roots[0])
          )
          const optional = !!(property.flags & ts.SymbolFlags.Optional)
          const required = value.isUnion()
            ? value.types.filter((t) => !(t.flags & flag.Undefined))
            : [value]
          if (property.getName() === "metadata")
            return (
              JSON.stringify(property.getName()) +
              ": z.json().transform(value => redactMetadata(value))" +
              (optional ? ".optional()" : "")
            )
          let exprs
          try {
            exprs = [...new Set(required.map((t) => schema(t, depth + 1)))]
          } catch (error) {
            throw new Error(property.getName() + ": " + error.message)
          }
          const expr =
            exprs.length === 1 ? exprs[0] : "z.union([" + exprs.join(",") + "])"
          return (
            JSON.stringify(property.getName()) +
            ":" +
            expr +
            (optional ? ".optional()" : "")
          )
        })
        .join(",") +
      "})"
    )
  const index = checker.getIndexTypeOfType(type, ts.IndexKind.String)
  if (index) return "z.record(z.string()," + schema(index, depth + 1) + ")"
  throw new Error("Unsupported transport type: " + checker.typeToString(type))
}
const contracts = definitions.map(([route, file, name]) => {
  const sf = program.getSourceFile(path.join(root, "lib/types", file + ".ts"))
  const symbol = checker
    .getExportsOfModule(checker.getSymbolAtLocation(sf))
    .find((s) => s.getName() === name)
  if (!symbol) throw new Error(name)
  const type = checker.getDeclaredTypeOfSymbol(symbol)
  try {
    return JSON.stringify(route) + ": " + schema(type)
  } catch (error) {
    throw new Error(route + ": " + error.message)
  }
})
const output =
  '// Generated from lib/types by scripts/generate-contracts.mjs. Regenerate when DTO types change.\nimport { z } from "zod"\nimport { ApiError } from "./errors"\nimport { redactMetadata } from "./redact"\nconst contracts = {\n' +
  contracts.join(",\n") +
  '\n} as const\n\nexport function projectPortalData<T>(pathname: string, data: T): T {\n const key = pathname.startsWith("/employees/") ? "employeeDetail" : pathname.replace(/^\\//, "")\n const contract = contracts[key as keyof typeof contracts]\n if (!contract) throw new Error("Missing read contract")\n const result = contract.safeParse(data)\n if (!result.success) { console.error("[frontend] Invalid Hono read contract", { module: key, fields: result.error.issues.map(issue => issue.path.join(".")).slice(0, 10) }); throw new ApiError("The service returned an incompatible response. Please try again.", 502) }\n return result.data as T\n}\n'
const target = path.join(root, "lib/api/contracts.ts")
const style = await resolveConfig(target)
const formatted = await format(output, {
  ...style,
  plugins: [],
  parser: "typescript",
})
if (process.argv.includes("--check")) {
  if (fs.readFileSync(target, "utf8") !== formatted)
    throw new Error(
      "Read contracts are out of date. Run pnpm contracts:generate in frontend."
    )
} else fs.writeFileSync(target, formatted)

console.log(
  "Generated " +
    contracts.length +
    " validated, field-projected read contracts."
)
