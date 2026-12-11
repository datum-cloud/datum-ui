'use client'

import type { KeyboardEvent } from 'react'
import { Braces } from 'lucide-react'
import { useId, useState } from 'react'
import { cn } from '../../../../../utils/cn'
import { Button } from '../../../../base/button'
import { Popover, PopoverContent, PopoverTrigger } from '../../../../base/popover'
import { Textarea } from '../../../../base/textarea'
import { Icon } from '../../../../icons/icon-wrapper'
import { auditCelProblem, MAX_AUDIT_CEL_LENGTH } from './model'

export interface AuditLogCelFilterProps {
  /** The applied filter. */
  value: string
  onChange: (cel: string) => void
  className?: string
}

const FIELDS = 'verb, auditID, user.username, user.uid, responseStatus.code, objectRef.resource, objectRef.apiGroup, objectRef.namespace, objectRef.name'

/**
 * An opt-in "CEL" button for the toolbar that opens a free-form CEL filter,
 * ANDed with the sidebar's filters and the search. A filter whose brackets or
 * strings don't close (or that has a `//` comment) is refused here, before it
 * reaches the query; the server reports anything else it can't compile in the
 * table's error state.
 */
export function AuditLogCelFilter({ value, onChange, className }: AuditLogCelFilterProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [tried, setTried] = useState(false)
  const inputId = useId()
  const hintId = useId()
  const problemId = useId()
  const problem = tried ? auditCelProblem(draft) : undefined
  const active = value.trim() !== ''

  const apply = () => {
    setTried(true)
    if (auditCelProblem(draft))
      return
    onChange(draft.trim())
    setOpen(false)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      apply()
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setDraft(value)
          setTried(false)
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="secondary"
          theme="outline"
          size="xs"
          className={cn('shrink-0 gap-1.5', className)}
          aria-label={active ? 'CEL filter (applied)' : 'CEL filter'}
          data-slot="audit-logs-cel"
          data-active={active || undefined}
        >
          <Icon icon={Braces} size={14} aria-hidden />
          CEL
          {active && <span aria-hidden className="bg-primary size-1.5 rounded-full" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(32rem,calc(100vw-2rem))] p-3">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            apply()
          }}
        >
          <label htmlFor={inputId} className="text-sm font-medium">CEL filter</label>
          <Textarea
            id={inputId}
            value={draft}
            maxLength={MAX_AUDIT_CEL_LENGTH}
            onChange={(event) => {
              setDraft(event.target.value)
              setTried(false)
            }}
            onKeyDown={onKeyDown}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="verb == 'delete' && objectRef.namespace == 'production'"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${problemId} ${hintId}` : hintId}
            // 16px on phones so iOS doesn't zoom on focus.
            className="min-h-20 font-mono md:text-xs"
          />
          {problem && <p id={problemId} role="alert" className="text-destructive text-xs">{problem}</p>}
          <p id={hintId} className="text-muted-foreground text-xs">
            {`ANDed with the other filters. Fields: ${FIELDS}. ⌘/Ctrl+Enter applies.`}
          </p>
          <div className="flex justify-end gap-2">
            {active && (
              <Button
                type="secondary"
                theme="borderless"
                size="small"
                onClick={() => {
                  setDraft('')
                  onChange('')
                  setOpen(false)
                }}
              >
                Clear
              </Button>
            )}
            <Button htmlType="submit" type="primary" size="small">Apply</Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
