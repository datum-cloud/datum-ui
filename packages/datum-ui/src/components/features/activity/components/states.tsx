'use client'

import type { ReactNode } from 'react'
import type { ActivityDensity } from './types'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Skeleton } from '../../../base/skeleton'
import { isActivityForbidden } from '../client/errors'

const WIDTHS = ['62%', '44%', '56%', '38%', '50%']

/** Placeholder rows shaped like real ones: a mark, one line, a short time. */
export function ActivitySkeleton({ rows = 5, density = 'comfortable' }: { rows?: number, density?: ActivityDensity }) {
  const compact = density === 'compact'
  return (
    <div data-slot="activity-skeleton" className="flex flex-col" role="status" aria-label="Loading activity">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className={cn('flex items-center', compact ? 'gap-2.5 px-2 py-1.5' : 'gap-3 px-3 py-2')}
        >
          <Skeleton className={cn('shrink-0 rounded-full', compact ? 'size-4' : 'size-5')} />
          <div className="flex h-5 min-w-0 flex-1 items-center">
            <Skeleton className="h-3 rounded-sm" style={{ width: WIDTHS[index % WIDTHS.length] }} />
          </div>
          {!compact && <Skeleton className="h-3 w-6 shrink-0 rounded-sm" />}
        </div>
      ))}
    </div>
  )
}

/** A few quiet lines in place of the list. */
function Message({
  slot,
  role,
  density,
  title,
  description,
  action,
}: {
  slot: string
  role?: 'alert'
  density: ActivityDensity
  title: string
  description?: ReactNode
  action?: ReactNode
}) {
  const compact = density === 'compact'
  return (
    <div
      data-slot={slot}
      role={role}
      className={cn('flex flex-col gap-1', compact ? 'items-start px-2 py-3' : 'items-center px-3 py-12 text-center')}
    >
      <p className="text-foreground text-sm font-medium">{title}</p>
      {description && <p className="text-muted-foreground max-w-sm text-sm">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ActivityEmpty({
  density,
  filtered,
  onClearFilters,
}: {
  density: ActivityDensity
  /** User filters are narrowing the result. */
  filtered: boolean
  onClearFilters?: () => void
}) {
  return (
    <Message
      slot="activity-empty"
      density={density}
      title={filtered ? 'No activity matches these filters' : 'No activity yet'}
      description={filtered
        ? 'Try a wider time range or fewer filters.'
        : 'Changes made here will show up as they happen.'}
      action={filtered && onClearFilters && (
        <Button type="secondary" theme="outline" size="xs" onClick={onClearFilters}>Clear filters</Button>
      )}
    />
  )
}

/** Restricted (403) or failed, with Try again for anything but a permission problem. */
export function ActivityError({
  density,
  error,
  onRetry,
}: {
  density: ActivityDensity
  error: Error
  onRetry: () => void
}) {
  const forbidden = isActivityForbidden(error)
  return (
    <Message
      slot={forbidden ? 'activity-forbidden' : 'activity-error'}
      role="alert"
      density={density}
      title={forbidden ? 'You don\'t have access to this activity' : 'Couldn\'t load activity'}
      description={forbidden
        ? 'Ask an administrator for permission to view activity here.'
        : error.message || 'Something went wrong. Try again in a moment.'}
      action={!forbidden && (
        <Button type="secondary" theme="outline" size="xs" onClick={onRetry}>Try again</Button>
      )}
    />
  )
}
