'use client'

import type { ReactNode } from 'react'
import type { ActivityDensity } from './types'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Skeleton } from '../../../base/skeleton'
import { isActivityForbidden } from '../client/errors'
import { ACTIVITY_SKELETON_DELAY_MS, useElapsed } from '../hooks/use-elapsed'

/** A static block under reduced motion; a slow pulse otherwise. */
const BLOCK = 'rounded-sm motion-reduce:animate-none'

const WIDTHS = ['62%', '44%', '56%', '38%', '50%', '47%', '58%']
const widthAt = (index: number) => WIDTHS[index % WIDTHS.length]

/** A comfortable row: the 28px mark column, one line, the time at the right. */
function SkeletonRow({ index, mark = true }: { index: number, mark?: boolean }) {
  return (
    <div className="flex items-start gap-3 px-3 py-1.5">
      {mark ? <Skeleton className={cn(BLOCK, 'size-7 shrink-0 rounded-full')} /> : <span className="w-7 shrink-0" />}
      <div className="flex h-7 min-w-0 flex-1 items-center">
        <Skeleton className={cn(BLOCK, 'h-3')} style={{ width: widthAt(index) }} />
      </div>
      {/* Where the time sits, clear of the chevron and the row menu. */}
      <div className="flex h-7 shrink-0 items-center pr-11 pl-2">
        <Skeleton className={cn(BLOCK, 'h-3 w-8')} />
      </div>
    </div>
  )
}

export interface ActivitySkeletonProps {
  /** Rows to draw. Default: a screenful for a page, 5 for a compact panel. Pass a feed's `limit` so a card keeps its height. */
  rows?: number
  density?: ActivityDensity
  /** Draw a day header above the rows (comfortable). Default true. */
  dayHeader?: boolean
  /** Draw one of the groups as a thread: a header, then indented lines on a rail (comfortable). Default true. */
  thread?: boolean
  /** Milliseconds before anything shows. The space is held meanwhile. Default `ACTIVITY_SKELETON_DELAY_MS`. */
  delay?: number
  className?: string
}

/**
 * Placeholders shaped like the feed they stand in for, so nothing moves when
 * the rows arrive: a day header, rows with a mark, a line and a time, and one
 * thread. Compact feeds get compact rows. Nothing is drawn for the first
 * moments (`delay`), which keeps a fast response from flashing; the space is
 * reserved from the start. The blocks are hidden from assistive technology,
 * which hears "Loading activity" instead.
 */
export function ActivitySkeleton({
  rows,
  density = 'comfortable',
  dayHeader = true,
  thread = true,
  delay = ACTIVITY_SKELETON_DELAY_MS,
  className,
}: ActivitySkeletonProps) {
  const compact = density === 'compact'
  const visible = useElapsed(delay)
  const count = Math.max(1, rows ?? (compact ? 5 : 8))
  // A thread needs room for its header and a couple of rows beside ordinary ones.
  const threaded = !compact && thread && count >= 6
  const threadRows = threaded ? 3 : 0
  const before = threaded ? 2 : count
  const after = threaded ? count - before - 1 - threadRows : 0

  return (
    <div data-slot="activity-skeleton" data-state={visible ? 'visible' : 'pending'} className={className}>
      <span role="status" className="sr-only">{visible ? 'Loading activity' : ''}</span>
      <div
        aria-hidden
        className={cn('flex flex-col', visible ? 'animate-in fade-in-0 duration-200 ease-out motion-reduce:animate-none' : 'invisible')}
      >
        {compact
          ? Array.from({ length: count }, (_, index) => (
              <div key={index} className="flex items-center gap-2.5 px-2 py-1.5" data-slot="activity-skeleton-row">
                <Skeleton className={cn(BLOCK, 'size-4 shrink-0 rounded-full')} />
                <div className="flex h-5 min-w-0 flex-1 items-center gap-2">
                  <Skeleton className={cn(BLOCK, 'h-3')} style={{ width: widthAt(index) }} />
                  <Skeleton className={cn(BLOCK, 'h-3 w-5 shrink-0')} />
                </div>
              </div>
            ))
          : (
              <>
                {dayHeader && (
                  <div className="flex h-9 items-center px-3" data-slot="activity-skeleton-header">
                    <Skeleton className={cn(BLOCK, 'h-3 w-14')} />
                  </div>
                )}
                {Array.from({ length: before }, (_, index) => (
                  <div key={`a${index}`} data-slot="activity-skeleton-row"><SkeletonRow index={index} /></div>
                ))}
                {threaded && (
                  <div className="relative" data-slot="activity-skeleton-thread">
                    <div className="flex items-start gap-3 px-3 py-1.5">
                      <Skeleton className={cn(BLOCK, 'size-7 shrink-0 rounded-full')} />
                      <div className="flex h-7 items-center"><Skeleton className={cn(BLOCK, 'h-3 w-32')} /></div>
                    </div>
                    <span className="bg-border absolute top-[2.375rem] bottom-1.5 left-[calc(0.75rem+13.5px)] w-px" />
                    {Array.from({ length: threadRows }, (_, index) => (
                      <div key={index} data-slot="activity-skeleton-row"><SkeletonRow index={index + 3} mark={false} /></div>
                    ))}
                  </div>
                )}
                {Array.from({ length: after }, (_, index) => (
                  <div key={`b${index}`} data-slot="activity-skeleton-row"><SkeletonRow index={index + 5} /></div>
                ))}
              </>
            )}
      </div>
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
