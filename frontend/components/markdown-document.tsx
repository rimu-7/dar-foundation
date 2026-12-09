import * as React from "react"
import { cn } from "@/lib/utils"

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = []
  const regex = /(\*\*\*[^*]+?\*\*\*|\*\*[^*]+?\*\*|\*[^*]+?\*|`[^`]+?`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null = regex.exec(text)
  let partIdx = 0

  while (match !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index))
    }
    const raw = match[0]
    const key = `${keyPrefix}-${partIdx++}`
    if (raw.startsWith("***") && raw.endsWith("***")) {
      tokens.push(
        <strong key={key} className="font-semibold text-foreground italic">
          {raw.slice(3, -3)}
        </strong>
      )
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={key} className="font-semibold text-foreground">
          {raw.slice(2, -2)}
        </strong>
      )
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push(
        <em key={key} className="italic">
          {raw.slice(1, -1)}
        </em>
      )
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push(
        <code
          key={key}
          className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground"
        >
          {raw.slice(1, -1)}
        </code>
      )
    } else {
      tokens.push(raw)
    }
    lastIndex = match.index + raw.length
    match = regex.exec(text)
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex))
  }

  return tokens
}

/**
 * Renders stored Markdown as clean, XSS-safe official React JSX blocks
 * (headings, bold/italic, bullet lists, numbered lists, quote callouts, dividers).
 */
export function MarkdownDocument({
  content,
  className,
}: {
  content: string
  className?: string
}) {
  const lines = content.replace(/\r\n/g, "\n").split("\n")
  const nodes: React.ReactNode[] = []
  let idx = 0

  while (idx < lines.length) {
    const trimmed = lines[idx]?.trim() ?? ""
    if (!trimmed) {
      idx++
      continue
    }

    if (trimmed === "---" || trimmed === "***") {
      nodes.push(<hr key={`hr-${idx}`} className="my-2.5 border-border/80" />)
      idx++
      continue
    }

    if (trimmed.startsWith("# ")) {
      nodes.push(
        <h1
          key={`h1-${idx}`}
          className="border-b border-border/70 pb-1.5 text-lg font-bold tracking-tight text-foreground"
        >
          {renderInlineMarkdown(trimmed.slice(2), `h1-${idx}`)}
        </h1>
      )
      idx++
      continue
    }

    if (trimmed.startsWith("## ") || trimmed.startsWith("### ")) {
      const headingText = trimmed.startsWith("### ")
        ? trimmed.slice(4)
        : trimmed.slice(3)
      nodes.push(
        <h2
          key={`h2-${idx}`}
          className="pt-1 text-base font-semibold text-primary"
        >
          {renderInlineMarkdown(headingText, `h2-${idx}`)}
        </h2>
      )
      idx++
      continue
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = []
      const start = idx
      while (idx < lines.length && (lines[idx]?.trim() ?? "").startsWith("> ")) {
        quoteLines.push(lines[idx]!.trim().slice(2))
        idx++
      }
      nodes.push(
        <blockquote
          key={`bq-${start}`}
          className="rounded-r-lg border-l-4 border-primary bg-primary/[0.06] px-3.5 py-2 text-xs leading-relaxed text-foreground/90 sm:text-sm"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx} className={qIdx > 0 ? "mt-1" : undefined}>
              {renderInlineMarkdown(ql, `bq-${start}-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      )
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = []
      const start = idx
      while (idx < lines.length && /^[-*]\s+/.test(lines[idx]?.trim() ?? "")) {
        items.push(lines[idx]!.trim().replace(/^[-*]\s+/, ""))
        idx++
      }
      nodes.push(
        <ul
          key={`ul-${start}`}
          className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-foreground sm:text-sm"
        >
          {items.map((item, iIdx) => (
            <li key={iIdx}>
              {renderInlineMarkdown(item, `ul-${start}-${iIdx}`)}
            </li>
          ))}
        </ul>
      )
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      const start = idx
      while (idx < lines.length && /^\d+\.\s+/.test(lines[idx]?.trim() ?? "")) {
        items.push(lines[idx]!.trim().replace(/^\d+\.\s+/, ""))
        idx++
      }
      nodes.push(
        <ol
          key={`ol-${start}`}
          className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-foreground sm:text-sm"
        >
          {items.map((item, iIdx) => (
            <li key={iIdx}>
              {renderInlineMarkdown(item, `ol-${start}-${iIdx}`)}
            </li>
          ))}
        </ol>
      )
      continue
    }

    nodes.push(
      <p
        key={`p-${idx}`}
        className="text-xs leading-relaxed text-foreground sm:text-sm"
      >
        {renderInlineMarkdown(trimmed, `p-${idx}`)}
      </p>
    )
    idx++
  }

  return <div className={cn("space-y-2.5", className)}>{nodes}</div>
}
