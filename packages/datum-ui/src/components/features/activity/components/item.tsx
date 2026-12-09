'use client'

import type { Activity } from '../types'
import type { ActivityDensity, ActivityTimestampMode } from './types'
import { memo } from 'react'
import { cn } from '../../../../utils/cn'
import { summaryDisplayText } from '../utils/summary'
import { detectVerb, VERB_LABELS } from '../utils/verb'
import { ActivityActor } from './actor'
import { ActivityRowActions } from './filter-actions'
import { ActivitySummaryText, ActivityTime, ActivityVia } from './parts'

export interface ActivityItemProps {
  activity: Activity
  /** Default `comfortable`. */
  density?: ActivityDensity
  /** Actor mark. Default true. */
  actor?: boolean
  /** Verb label (Created / Updated / Deleted). Default false: the sentence already says it. */
  verb?: boolean
  /** "via CLI" / "via Terraform" before the time, on rows wide enough (comfortable only). Default true. */
  via?: boolean
  /** Default `relative` ("3m", then a short date after a week). */
  timestamp?: ActivityTimestampMode
  /** Turn resource mentions into links (via Root's `resolveLink`). Default true. */
  links?: boolean
  /** "Only this" / "Exclude" menu, shown on hover or focus. Default false. */
  filterActions?: boolean
  /** Makes the row a button that calls this. */
  onOpen?: (activity: Activity) => void
  /** The row's detail is open. */
  selected?: boolean
  /** Similar activities folded under this row; shows a quiet "+N similar". */
  similarCount?: number
  /** The folded run is expanded. */
  similarOpen?: boolean
  /** Passed back to `onToggleSimilar`. */
  runKey?: string
  /** Toggle the run; `byPointer` is false for keyboard activation (no animation). */
  onToggleSimilar?: (runKey: string, byPointer: boolean) => void
  className?: string
}

/**
 * One activity on one line.
 *
 *   comfortable  (mark) Alice Nguyen updated HTTPProxy api-gateway  +2 similar   via CLI   3m  ⋮
 *   compact       │mark  Alice Nguyen updated HTTPProxy api-gateway · 3m
 *
 * Names carry the sentence in medium weight; the rest is quiet. The sentence
 * truncates with an ellipsis and the full text is the row's title. Compact
 * rows hang off a thin rail, with the time inline after the sentence.
 *
 * The row opens through a stretched button behind the content; links sit
 * above it as their own focus stops, never nested in it.
 */
function ActivityItemInner({
  activity,
  density = 'comfortable',
  actor = true,
  verb = false,
  via = true,
  timestamp = 'relative',
  links = true,
  filterActions = false,
  onOpen,
  selected = false,
  similarCount = 0,
  similarOpen = false,
  runKey,
  onToggleSimilar,
  className,
}: ActivityItemProps) {
  const compact = density === 'compact'
  const text = summaryDisplayText(activity)
  // Content sits above the stretched button and lets clicks fall through.
  const passThrough = onOpen ? 'pointer-events-none relative' : 'relative'
  const detected = verb ? detectVerb(activity.spec?.summary) : undefined
  const verbLabel = detected
    ? (detected.word ? detected.word.charAt(0).toUpperCase() + detected.word.slice(1) : VERB_LABELS[detected.verb])
    : undefined

  return (
    <div
      data-slot="activity-item"
      data-density={density}
      data-state={selected ? 'selected' : undefined}
      className={cn(
        'group/row @container/row relative flex items-center rounded-md',
        'transition-colors duration-150 ease-out',
        onOpen && 'hover:bg-foreground/[0.03]',
        'data-[state=selected]:bg-foreground/[0.05]',
        compact ? 'gap-2.5 px-2 py-1.5' : 'gap-3 px-3 py-2',
        // Compact rows hang off a thin rail that runs from one mark to the next.
        compact && actor && 'before:bg-border before:absolute before:top-[calc(50%+11px)] before:left-[calc(0.5rem+7.5px)] before:h-[calc(100%-22px)] before:w-px [article:last-child_&]:before:hidden',
        className,
      )}
    >
      {onOpen && (
        <button
          type="button"
          className="focus-visible:ring-ring absolute inset-0 cursor-pointer rounded-md focus-visible:ring-2 focus-visible:outline-none"
          aria-label={`Show details: ${text || 'activity'}`}
          aria-haspopup="dialog"
          title={text}
          data-slot="activity-item-open"
          onClick={() => onOpen(activity)}
        />
      )}
      {actor && (
        <span className={cn(passThrough, 'flex shrink-0')}>
          <ActivityActor activity={activity} size={compact ? 'sm' : 'md'} />
        </span>
      )}
      <p className={cn(passThrough, 'min-w-0 truncate text-sm leading-5')} title={onOpen ? undefined : text}>
        <ActivitySummaryText activity={activity} links={links} />
      </p>
      {compact && timestamp && (
        <span className={cn(passThrough, '-ml-1 flex shrink-0')}>
          <ActivityTime activity={activity} mode={timestamp} prefix="· " />
        </span>
      )}
      {similarCount > 0 && onToggleSimilar && runKey !== undefined && (
        <button
          type="button"
          aria-expanded={similarOpen}
          data-slot="activity-run-toggle"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring relative shrink-0 cursor-pointer rounded-sm text-xs whitespace-nowrap tabular-nums transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
          onClick={event => onToggleSimilar(runKey, event.detail > 0)}
        >
          {similarOpen ? 'Hide similar' : `+${similarCount} similar`}
        </button>
      )}
      {!compact && (
        <span className={cn(passThrough, 'ml-auto flex shrink-0 items-center gap-3 pl-2')}>
          {via && <ActivityVia activity={activity} className="hidden @xl/row:inline" />}
          {verbLabel && (
            <span className="border-border text-muted-foreground rounded-sm border px-1.5 text-xs leading-5" data-slot="activity-verb">
              {verbLabel}
            </span>
          )}
          {timestamp && <ActivityTime activity={activity} mode={timestamp} className="min-w-7 text-right" />}
        </span>
      )}
      {compact && verbLabel && (
        <span className={cn(passThrough, 'border-border text-muted-foreground shrink-0 rounded-sm border px-1.5 text-xs leading-5')} data-slot="activity-verb">
          {verbLabel}
        </span>
      )}
      {filterActions && (
        <span className={cn('relative -my-1 flex shrink-0 items-center', compact && 'ml-auto')}>
          <ActivityRowActions activity={activity} />
        </span>
      )}
    </div>
  )
}

/**
 * Memoised: a row only re-renders when its activity or one of its own props
 * changes, not on every live tick. Pass stable callbacks.
 */
export const ActivityItem = memo(ActivityItemInner)
