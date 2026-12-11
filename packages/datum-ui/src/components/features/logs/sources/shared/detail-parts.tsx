'use client'

import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useCopyToClipboard } from '../../../../../hooks/use-copy-to-clipboard'
import { cn } from '../../../../../utils/cn'
import { Button } from '../../../../base/button'
import { CopyStateIcon } from '../../../_shared'
import { LogsDetailSection } from '../../components/detail'

/** Icon button that copies `text`. */
export function CopyButton({ text, label }: { text: string, label: string }) {
  const [copied, copy] = useCopyToClipboard()
  return (
    <Button
      type="secondary"
      theme="borderless"
      size="icon"
      className="text-muted-foreground hover:text-foreground -my-1 size-6 shrink-0"
      aria-label={label}
      onClick={() => copy(text, { withToast: true })}
    >
      <CopyStateIcon copied={copied} size={14} strokeWidth={1} absoluteStrokeWidth />
    </Button>
  )
}

export interface DetailField {
  label: string
  value: ReactNode
  /** Copy button for the raw value. */
  copy?: { text: string, label: string }
  /** Monospace (ids, paths, names). Default true. */
  mono?: boolean
}

/**
 * Label / value rows in a bordered list, like the panel's Labels section.
 * Rows without a value are left out.
 */
export function DetailFields({ fields, className }: { fields: readonly (DetailField | false | null | undefined)[], className?: string }) {
  const shown = fields.filter((field): field is DetailField =>
    !!field && field.value !== undefined && field.value !== null && field.value !== '')
  if (shown.length === 0)
    return null
  return (
    <dl className={cn('overflow-hidden rounded-md border', className)}>
      {shown.map(field => (
        <div
          key={field.label}
          className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-start gap-x-3 border-b px-3 py-2 last:border-b-0"
        >
          <dt className="text-muted-foreground truncate text-3xs leading-5">{field.label}</dt>
          <dd className={cn('min-w-0 text-xs leading-5 break-all', field.mono !== false && 'font-mono')}>{field.value}</dd>
          {field.copy ? <CopyButton text={field.copy.text} label={field.copy.label} /> : <span />}
        </div>
      ))}
    </dl>
  )
}

export interface RawJsonProps {
  title: string
  /** What to show; nothing renders when undefined. */
  value: unknown
  /** Start expanded. Default false. */
  defaultOpen?: boolean
  /** Accessible name of the copy button. Default "Copy <title>". */
  copyLabel?: string
  className?: string
}

/**
 * A JSON value collapsed behind Show / Hide, with a copy button once open
 * (the Activity raw-object pattern). Nothing is serialised until it opens.
 */
export function RawJson({ title, value, defaultOpen = false, copyLabel, className }: RawJsonProps) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  if (value === undefined)
    return null
  const json = open ? JSON.stringify(value, null, 2) : ''
  return (
    <LogsDetailSection
      title={title}
      className={className}
      actions={(
        <>
          {open && <CopyButton text={json} label={copyLabel ?? `Copy ${title.toLowerCase()}`} />}
          <Button
            type="secondary"
            theme="borderless"
            size="xs"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => setOpen(v => !v)}
          >
            {open ? 'Hide' : 'Show'}
          </Button>
        </>
      )}
    >
      {open && (
        <pre
          id={id}
          data-slot="logs-raw-json"
          className="bg-muted text-foreground max-h-80 overflow-auto rounded-md border p-3 font-mono text-xs leading-5"
        >
          {json}
        </pre>
      )}
    </LogsDetailSection>
  )
}
