'use client'

import type { MouseEvent, ReactNode } from 'react'
import { createElement } from 'react'
import { cn } from '../../../../utils/cn'
import { Skeleton } from '../../../base/skeleton'
import { Tooltip } from '../../../base/tooltip'
import { formatAbsoluteDate, getBrowserTimezone, parseDate } from '../../date-time/formatters'
import { isActivityForbidden } from '../client/errors'
import { useActivityClock } from '../hooks/use-activity-clock'
import { ACTIVITY_SKELETON_DELAY_MS, useElapsed } from '../hooks/use-elapsed'
import { compactTimeAgo } from '../utils/compact-time'
import { CURRENT_USER_LABELS, isCurrentUserActor, summaryPlainText } from '../utils/current-user'
import { isSafeHref } from '../utils/href'
import { actorLabel } from '../utils/summary'
import { detectVerb, VERB_LABELS } from '../utils/verb'
import { ActivityActor } from './actor'
import { useActivity, useActivityStable } from './context'

export interface ActivitySummaryProps {
  /** 16px actor mark before the text. Default true. */
  actor?: boolean
  /** Where the full (filtered) feed lives; makes the line a link. */
  href?: string
  /** Makes the line a button (or handles the link's click). */
  onClick?: (event: MouseEvent<HTMLElement>) => void
  /** Replaces "No recent activity". */
  emptyState?: ReactNode
  className?: string
}

/** The line's shape while the latest activity loads; nothing for the first moments, so a fast answer doesn't flash. */
function SummarySkeleton({ actor, className }: { actor: boolean, className: string }) {
  const visible = useElapsed(ACTIVITY_SKELETON_DELAY_MS)
  return (
    <span className={className} data-slot="activity-summary" data-state="loading">
      <span role="status" className="sr-only">{visible ? 'Loading latest activity' : ''}</span>
      {/* Space for the line is held from the start; the blocks appear after the delay. */}
      <span aria-hidden className={cn('inline-flex h-5 items-center gap-1.5', visible ? 'animate-in fade-in-0 duration-200 ease-out motion-reduce:animate-none' : 'invisible')}>
        {actor && <Skeleton className="size-4 shrink-0 rounded-full motion-reduce:animate-none" />}
        <Skeleton className="h-3 w-44 rounded-sm motion-reduce:animate-none" />
      </span>
    </span>
  )
}

/**
 * One line for a resource header, from the latest activity in Root's feed:
 *
 *   (mark) Updated by Alice Nguyen · 3m ago
 *
 * The viewer's own change reads "Updated by you". The tooltip carries the
 * full sentence, with their name, and the exact time. Give it an `href` (or
 * `onClick`) to lead to the filtered feed; otherwise, with `Activity.Detail`
 * mounted, it opens the detail.
 */
export function ActivitySummary({ actor = true, href, onClick, emptyState, className }: ActivitySummaryProps) {
  const { feed, mounted, selectActivity } = useActivity()
  const { linkComponent, currentUser, showSystemDetails } = useActivityStable()
  const now = useActivityClock()
  const latest = feed.activities[0]
  const base = cn('text-muted-foreground inline-flex min-w-0 max-w-full items-center gap-1.5 text-sm', className)

  if (feed.isLoading && !latest)
    return <SummarySkeleton actor={actor} className={base} />
  if (feed.error && !latest) {
    return (
      <span className={base} data-slot="activity-summary" data-state="error">
        {isActivityForbidden(feed.error) ? 'Activity is restricted' : 'Activity unavailable'}
      </span>
    )
  }
  if (!latest) {
    return (
      <span className={base} data-slot="activity-summary" data-state="empty">
        {emptyState ?? 'No recent activity'}
      </span>
    )
  }

  const { verb, word } = detectVerb(latest.spec?.summary)
  const verbLabel = word ? word.charAt(0).toUpperCase() + word.slice(1) : VERB_LABELS[verb]
  const ago = compactTimeAgo(latest.metadata?.creationTimestamp, now)
  const date = parseDate(latest.metadata?.creationTimestamp ?? '')
  const exact = date ? formatAbsoluteDate(date, { timezone: getBrowserTimezone(), disableTimezone: false }) : ''

  const content = (
    <>
      {actor && <ActivityActor activity={latest} size="sm" tooltip={false} />}
      <span className="min-w-0 truncate">
        {verbLabel}
        {' by '}
        <span className="text-foreground font-medium">
          {isCurrentUserActor(latest, currentUser) ? CURRENT_USER_LABELS.object : actorLabel(latest, { systemDetails: showSystemDetails })}
        </span>
        {ago && (
          <span className="tabular-nums">
            {' · '}
            {ago}
          </span>
        )}
      </span>
    </>
  )

  const interactive = 'hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-sm transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none'
  const slots = { 'data-slot': 'activity-summary', 'data-state': 'ready' }
  let line: ReactNode
  if (href && isSafeHref(href)) {
    line = createElement(
      linkComponent ?? 'a',
      { href, ...(linkComponent ? { to: href } : {}), onClick, className: cn(base, interactive), ...slots },
      content,
    )
  }
  else if (onClick || mounted.detail) {
    line = (
      <button
        type="button"
        className={cn(base, interactive, 'text-left')}
        aria-haspopup={onClick ? undefined : 'dialog'}
        onClick={onClick ?? (() => selectActivity(latest))}
        {...slots}
      >
        {content}
      </button>
    )
  }
  else {
    line = <span className={base} {...slots}>{content}</span>
  }

  return (
    <Tooltip
      message={(
        <span className="flex max-w-80 flex-col gap-1">
          <span>{summaryPlainText(latest, { systemDetails: showSystemDetails })}</span>
          {exact && <span className="tabular-nums">{exact}</span>}
        </span>
      )}
    >
      {line}
    </Tooltip>
  )
}
