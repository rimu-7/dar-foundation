"use client"

import * as React from "react"
import {
  Bold,
  Eraser,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { htmlToMarkdown, markdownToSafeHtml } from "@/lib/markdown"
import { cn } from "@/lib/utils"

const QUICK_DIRECTIVE_TEMPLATES: Array<{
  label: string
  markdown: string
}> = [
  {
    label: "Official Memo",
    markdown: [
      "# Action Directive",
      "Please complete the objectives below accurately and update status once done.",
      "## Key Deliverables",
      "- Review assigned schedule and field checklist",
      "- Coordinate with team leads before close of shift",
      "- Submit clear summary notes upon completion",
      "> Ensure all deliverables follow Dar Charity Foundation quality standards.",
    ].join("\n\n"),
  },
  {
    label: "Field Inspection",
    markdown: [
      "# Field Site Inspection Brief",
      "## Priority Objectives",
      "1. Verify site attendance and safety readiness",
      "2. Document community beneficiary feedback cleanly",
      "3. Report any logistical blockers immediately",
      "> Attach accurate location notes in your daily completion report.",
    ].join("\n\n"),
  },
]

const TOOLBAR_COMMANDS: Array<{
  key: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  command: string
  value?: string
}> = [
  {
    key: "h1",
    label: "Heading 1 (H1)",
    icon: Heading1,
    command: "formatBlock",
    value: "H1",
  },
  {
    key: "h2",
    label: "Heading 2 (H2)",
    icon: Heading2,
    command: "formatBlock",
    value: "H2",
  },
  {
    key: "p",
    label: "Normal Text",
    icon: Pilcrow,
    command: "formatBlock",
    value: "P",
  },
  {
    key: "bold",
    label: "Bold (Ctrl/Cmd+B)",
    icon: Bold,
    command: "bold",
  },
  {
    key: "italic",
    label: "Italic (Ctrl/Cmd+I)",
    icon: Italic,
    command: "italic",
  },
  {
    key: "ul",
    label: "Bullet List",
    icon: List,
    command: "insertUnorderedList",
  },
  {
    key: "ol",
    label: "Numbered List",
    icon: ListOrdered,
    command: "insertOrderedList",
  },
  {
    key: "quote",
    label: "Official Callout Quote",
    icon: Quote,
    command: "formatBlock",
    value: "BLOCKQUOTE",
  },
  {
    key: "hr",
    label: "Horizontal Divider",
    icon: Minus,
    command: "insertHorizontalRule",
  },
  {
    key: "clear",
    label: "Clear Inline Formatting",
    icon: Eraser,
    command: "removeFormat",
  },
]

interface OfficialTaskEditorProps {
  syncKey: string | number
  initialMarkdown: string
  onMarkdownChange: (markdown: string) => void
  placeholder?: string
  disabled?: boolean
}

/**
 * Pure visual WYSIWYG-style Official Document Editor:
 * users format headings, bold, italic, lists, and callouts directly in the live
 * preview paper via the shortcut toolbar—no raw `#` or `**` markdown code shown.
 */
export function OfficialTaskEditor({
  syncKey,
  initialMarkdown,
  onMarkdownChange,
  placeholder = "Start typing your official task directive here, or use the formatting bar above for H1, H2, bold, italic, and lists...",
  disabled = false,
}: OfficialTaskEditorProps) {
  const editorRef = React.useRef<HTMLDivElement>(null)
  const [isEmpty, setIsEmpty] = React.useState(!initialMarkdown.trim())

  const emitMarkdown = React.useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const md = htmlToMarkdown(el)
    setIsEmpty(md.trim().length === 0)
    onMarkdownChange(md)
  }, [onMarkdownChange])

  // Sync HTML preview whenever parent resets or loads a template / delegated brief
  React.useEffect(() => {
    const el = editorRef.current
    if (!el) return
    el.innerHTML = initialMarkdown.trim()
      ? markdownToSafeHtml(initialMarkdown)
      : "<p><br /></p>"
    setIsEmpty(!initialMarkdown.trim())
  }, [syncKey, initialMarkdown])

  function runCommand(command: string, value?: string) {
    if (disabled) return
    const el = editorRef.current
    if (!el) return
    el.focus()
    try {
      document.execCommand(command, false, value)
    } catch {
      // Graceful fallback for unsupported command variants
    }
    emitMarkdown()
  }

  function insertPlainText(text: string) {
    if (disabled || !editorRef.current) return
    const selection = window.getSelection()
    const editor = editorRef.current
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) {
      editor.append(document.createTextNode(text.slice(0, 12000)))
    } else {
      const range = selection.getRangeAt(0)
      range.deleteContents()
      const node = document.createTextNode(text.slice(0, 12000))
      range.insertNode(node)
      range.setStartAfter(node)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    emitMarkdown()
  }

  function applyTemplate(templateMd: string) {
    if (disabled) return
    const el = editorRef.current
    if (!el) return
    el.innerHTML = markdownToSafeHtml(templateMd)
    el.focus()
    emitMarkdown()
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15">
      {/* Sticky Official Formatting Editor Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/35 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {TOOLBAR_COMMANDS.map((btn, idx) => {
            const Icon = btn.icon
            const showDivider = idx === 3 || idx === 5 || idx === 9
            return (
              <React.Fragment key={btn.key}>
                {showDivider && (
                  <Separator
                    orientation="vertical"
                    className="mx-0.5 h-5 bg-border"
                  />
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={disabled}
                  title={btn.label}
                  aria-label={btn.label}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    runCommand(btn.command, btn.value)
                  }}
                  className="h-7 gap-1 px-2 text-xs font-medium text-foreground hover:bg-background hover:text-primary"
                >
                  <Icon className="size-3.5" />
                  {(btn.key === "h1" || btn.key === "h2") && (
                    <span className="text-[11px] font-bold uppercase">
                      {btn.key}
                    </span>
                  )}
                </Button>
              </React.Fragment>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_DIRECTIVE_TEMPLATES.map((tpl) => (
            <Button
              key={tpl.label}
              type="button"
              variant="outline"
              size="xs"
              disabled={disabled}
              onMouseDown={(e) => {
                e.preventDefault()
                applyTemplate(tpl.markdown)
              }}
              className="h-7 gap-1 bg-background text-[11px]"
            >
              <Sparkles className="size-3 text-primary" />
              <span>{tpl.label}</span>
            </Button>
          ))}
        </div>
      </div>

      {/* Live Visual Document Surface (no raw markdown code shown) */}
      <div className="relative bg-background p-4 sm:p-5">
        {isEmpty && (
          <div className="pointer-events-none absolute inset-x-4 top-4 text-sm text-muted-foreground sm:inset-x-5 sm:top-5">
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Official task document editor"
          onPaste={(event) => {
            event.preventDefault()
            insertPlainText(event.clipboardData.getData("text/plain"))
          }}
          onDrop={(event) => {
            event.preventDefault()
            insertPlainText(event.dataTransfer.getData("text/plain"))
          }}
          onInput={emitMarkdown}
          onBlur={emitMarkdown}
          className={cn(
            "min-h-52 w-full text-sm leading-relaxed text-foreground outline-none",
            "[&_h1]:mb-2 [&_h1]:border-b [&_h1]:border-border/70 [&_h1]:pb-1.5 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:tracking-tight",
            "[&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-primary",
            "[&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5",
            "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5",
            "[&_blockquote]:my-2.5 [&_blockquote]:rounded-r-lg [&_blockquote]:border-l-4 [&_blockquote]:border-primary [&_blockquote]:bg-primary/[0.06] [&_blockquote]:px-3.5 [&_blockquote]:py-2 [&_blockquote]:italic",
            "[&_hr]:my-3 [&_hr]:border-border"
          )}
        />
      </div>
    </div>
  )
}
