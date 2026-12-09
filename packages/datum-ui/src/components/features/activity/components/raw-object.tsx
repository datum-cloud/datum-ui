'use client'

import type { Activity } from '../types'
import { useState } from 'react'
import { useCopyToClipboard } from '../../../../hooks/use-copy-to-clipboard'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { CopyStateIcon } from '../../_shared'
import { useActivity } from './context'

export interface ActivityRawObjectProps {
  /** Default: the open activity. */
  activity?: Activity | null
  /** Start expanded. Default false. */
  defaultOpen?: boolean
  className?: string
}

/**
 * The Activity as JSON, collapsed until asked for. For staff and provider
 * surfaces only: `Activity.Detail` never shows it unless given `rawObject`.
 */
export function ActivityRawObject({ activity: activityProp, defaultOpen = false, className }: ActivityRawObjectProps) {
  const { selectedActivity } = useActivity()
  const activity = activityProp === undefined ? selectedActivity : activityProp
  const [open, setOpen] = useState(defaultOpen)
  const [copied, copy] = useCopyToClipboard()
  if (!activity)
    return null
  const json = JSON.stringify(activity, null, 2)
  return (
    <section className={cn('flex flex-col gap-2', className)} data-slot="activity-raw-object">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Raw object</h4>
        <div className="flex items-center gap-1">
          {open && (
            <Button
              type="secondary"
              theme="borderless"
              size="icon"
              className="size-7"
              aria-label="Copy raw object"
              onClick={() => copy(json, { withToast: true })}
            >
              <CopyStateIcon copied={copied} size={14} />
            </Button>
          )}
          <Button
            type="secondary"
            theme="borderless"
            size="xs"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
          >
            {open ? 'Hide' : 'Show'}
          </Button>
        </div>
      </div>
      {open && (
        <pre className="bg-muted max-h-80 overflow-auto rounded-md border p-3 font-mono text-xs leading-5">
          {json}
        </pre>
      )}
    </section>
  )
}
