"use client"

import * as React from "react"
import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion"
import { cn } from "cn"
import { ChevronDownIcon } from "lucide-react"

const INTERACTIVE_SELECTOR =
  "a, button, input, select, textarea, label, [role='button'], [role='link'], [data-accordion-ignore]"

function Accordion({ className, ...props }: AccordionPrimitive.Root.Props) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      className={cn(
        "flex w-full flex-col overflow-hidden rounded-2xl border",
        className
      )}
      {...props}
    />
  )
}

function AccordionItem({ className, ...props }: AccordionPrimitive.Item.Props) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn(
        "transition-colors not-last:border-b data-open:bg-muted/35",
        className
      )}
      {...props}
    />
  )
}

function AccordionTrigger({
  className,
  children,
  ...props
}: AccordionPrimitive.Trigger.Props) {
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  function handleRowClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null
    if (!target) return
    // Let links, buttons, inputs, or the native trigger button handle their own clicks
    if (target.closest(INTERACTIVE_SELECTOR)) return
    // Don't toggle if the user is highlighting text to copy
    const selection =
      typeof window !== "undefined" ? window.getSelection()?.toString() : ""
    if (selection && selection.length > 0) return
    triggerRef.current?.click()
  }

  return (
    <AccordionPrimitive.Header
      render={<div />}
      role="heading"
      aria-level={3}
      className="flex w-full min-w-0"
    >
      <div
        onClick={handleRowClick}
        className={cn(
          "group/accordion-trigger flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 p-4 transition-colors hover:bg-muted/40",
          className
        )}
      >
        <div className="min-w-0 flex-1">{children}</div>
        <AccordionPrimitive.Trigger
          ref={triggerRef}
          data-slot="accordion-trigger"
          aria-label="Toggle details"
          className="group/details flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors group-hover/accordion-trigger:bg-muted/80 group-hover/accordion-trigger:text-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:size-8"
          {...props}
        >
          <ChevronDownIcon className="size-4 transition-transform duration-200 group-aria-expanded/details:rotate-180" />
        </AccordionPrimitive.Trigger>
      </div>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  className,
  children,
  ...props
}: AccordionPrimitive.Panel.Props) {
  return (
    <AccordionPrimitive.Panel
      data-slot="accordion-content"
      className="overflow-hidden px-4 text-sm data-open:animate-accordion-down data-closed:animate-accordion-up"
      {...props}
    >
      <div
        className={cn(
          "h-(--accordion-panel-height) pt-0 pb-4 data-ending-style:h-0 data-starting-style:h-0 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
          className
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Panel>
  )
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger }
