function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function inlineMarkdownToSafeHtml(line: string): string {
  let escaped = escapeHtml(line)
  escaped = escaped.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
  escaped = escaped.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  escaped = escaped.replace(/(?<!\*)\*(?!\*)([^*]+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>")
  return escaped
}

/**
 * Converts stored canonical Markdown into XSS-safe HTML for initializing the
 * visual preview editor without ever exposing raw `#` / `**` / `-` syntax.
 */
export function markdownToSafeHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n")
  const out: string[] = []
  let inUl = false
  let inOl = false
  let quoteLines: string[] = []

  const closeLists = () => {
    if (inUl) {
      out.push("</ul>")
      inUl = false
    }
    if (inOl) {
      out.push("</ol>")
      inOl = false
    }
  }

  const flushQuote = () => {
    if (quoteLines.length > 0) {
      out.push(
        `<blockquote>${quoteLines
          .map((l) => inlineMarkdownToSafeHtml(l))
          .join("<br />")}</blockquote>`
      )
      quoteLines = []
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    const trimmed = line.trim()

    if (!trimmed) {
      closeLists()
      flushQuote()
      continue
    }

    if (trimmed === "---" || trimmed === "***") {
      closeLists()
      flushQuote()
      out.push("<hr />")
      continue
    }

    if (trimmed.startsWith("> ")) {
      closeLists()
      quoteLines.push(trimmed.slice(2))
      continue
    }
    flushQuote()

    if (trimmed.startsWith("# ")) {
      closeLists()
      out.push(`<h1>${inlineMarkdownToSafeHtml(trimmed.slice(2))}</h1>`)
      continue
    }

    if (trimmed.startsWith("## ") || trimmed.startsWith("### ")) {
      closeLists()
      const text = trimmed.startsWith("### ") ? trimmed.slice(4) : trimmed.slice(3)
      out.push(`<h2>${inlineMarkdownToSafeHtml(text)}</h2>`)
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (inOl) {
        out.push("</ol>")
        inOl = false
      }
      if (!inUl) {
        out.push("<ul>")
        inUl = true
      }
      out.push(`<li>${inlineMarkdownToSafeHtml(trimmed.replace(/^[-*]\s+/, ""))}</li>`)
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) {
        out.push("</ul>")
        inUl = false
      }
      if (!inOl) {
        out.push("<ol>")
        inOl = true
      }
      out.push(`<li>${inlineMarkdownToSafeHtml(trimmed.replace(/^\d+\.\s+/, ""))}</li>`)
      continue
    }

    closeLists()
    out.push(`<p>${inlineMarkdownToSafeHtml(trimmed)}</p>`)
  }

  closeLists()
  flushQuote()
  return out.join("") || "<p><br /></p>"
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ")
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ""

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (tag === "br") return "\n"

  const inner = Array.from(el.childNodes).map(serializeInlineNode).join("")
  const trimmed = inner.trim()
  if (!trimmed) return inner.includes(" ") ? " " : ""

  const leadingSpace = inner.startsWith(" ") ? " " : ""
  const trailingSpace = inner.endsWith(" ") ? " " : ""

  if (tag === "strong" || tag === "b") {
    return `${leadingSpace}**${trimmed}**${trailingSpace}`
  }
  if (tag === "em" || tag === "i") {
    return `${leadingSpace}*${trimmed}*${trailingSpace}`
  }
  if (tag === "code") {
    return `${leadingSpace}\`${trimmed}\`${trailingSpace}`
  }
  return inner
}

function serializeBlockNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ").trim()
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ""

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()

  if (tag === "hr") return "---"
  if (tag === "br") return ""

  if (tag === "h1") {
    const txt = Array.from(el.childNodes).map(serializeInlineNode).join("").trim()
    return txt ? `# ${txt}` : ""
  }
  if (tag === "h2" || tag === "h3") {
    const txt = Array.from(el.childNodes).map(serializeInlineNode).join("").trim()
    return txt ? `## ${txt}` : ""
  }
  if (tag === "blockquote") {
    const raw = Array.from(el.childNodes).map(serializeInlineNode).join("").trim()
    if (!raw) return ""
    return raw
      .split("\n")
      .map((l) => `> ${l.trim()}`)
      .join("\n")
  }
  if (tag === "ul") {
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === "li")
      .map((li) => Array.from(li.childNodes).map(serializeInlineNode).join("").trim())
      .filter(Boolean)
      .map((line) => `- ${line}`)
    return items.join("\n")
  }
  if (tag === "ol") {
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === "li")
      .map((li) => Array.from(li.childNodes).map(serializeInlineNode).join("").trim())
      .filter(Boolean)
      .map((line, idx) => `${idx + 1}. ${line}`)
    return items.join("\n")
  }

  // Paragraph or div (browsers create <div> on Enter in contentEditable)
  const hasBlockChild = Array.from(el.children).some((c) =>
    ["h1", "h2", "h3", "ul", "ol", "blockquote", "hr", "p", "div"].includes(
      c.tagName.toLowerCase()
    )
  )
  if (hasBlockChild) {
    return Array.from(el.childNodes)
      .map(serializeBlockNode)
      .filter(Boolean)
      .join("\n\n")
  }

  const txt = Array.from(el.childNodes)
    .map(serializeInlineNode)
    .join("")
    .trim()
  return txt
}

/**
 * Serializes a rich `contentEditable` root element into clean canonical Markdown
 * ready to persist on the server.
 */
export function htmlToMarkdown(root: HTMLElement): string {
  const blocks = Array.from(root.childNodes)
    .map(serializeBlockNode)
    .map((b) => b.trim())
    .filter(Boolean)
  return blocks.join("\n\n").trim()
}

/**
 * Extracts a readable single-line summary from Markdown for collapsed accordion headers.
 */
export function extractMarkdownSummary(markdown: string, maxLen = 130): string {
  const plain = markdown
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^>\s+/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/^\d+\.\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/---+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  if (plain.length <= maxLen) return plain
  return `${plain.slice(0, maxLen - 1).trimEnd()}…`
}
