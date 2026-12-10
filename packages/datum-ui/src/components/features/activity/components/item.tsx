'use client'

import type { Activity } from '../types'
import type { ActivityDensity, ActivityTimestampMode } from './types'
import { ChevronDown } from 'lucide-react'
import { memo } from 'react'
import { cn } from '../../../../utils/cn'
import { Icon } from '../../../icons/icon-wrapper'
import { summaryPlainText } from '../utils/current-user'
import { detectVerb, VERB_LABELS } from '../utils/verb'
import { ActivityActor, ActivityInterfaceTag } from './actor'
import { useActivityStable } from './context'
import { ActivityRowActions } from './filter-actions'
import { ActivitySummaryText, ActivityTime } from './parts'

export interface ActivityItemProps {
  activity: Activity
  /** Default `comfortable`. */
  density?: ActivityDensity
  /** Actor mark. Default true. */
  actor?: boolean
  /** Verb label (Created / Updated / Deleted). Default false: the sentence already says it. */
  verb?: boolean
  /**
   * How the change was made, when it wasn't the console: a badge on the
   * mark's corner and a "CLI" tag beside the time (comfortable only).
   * Default true.
   */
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
  /**
   * The row opens its detail in place beneath it: it gets a chevron beside
   * the time and reports `selected` as `aria-expanded`. Default false (the
   * detail is a sheet, or there is none).
   */
  expandable?: boolean
  /** Id of the element holding the expanded detail, for `aria-controls`. */
  detailId?: string
  /**
   * The row sits under a thread header that names its actor: no mark (its
   * column stays empty, so sentences line up), no actor name at the start of
   * the sentence, no "via". Comfortable only. Default false.
   */
  threaded?: boolean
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

const VERB_CHIP = 'border-border text-muted-foreground shrink-0 rounded-sm border px-1.5 text-xs leading-5'

/**
 * One activity as one sentence.
 *
 *   comfortable  (mark) Alice Nguyen updated HTTPProxy api-gateway  +2 similar   >_ CLI  3m ⌄ ⋮
 *   compact       │mark  Alice Nguyen updated HTTPProxy api-gateway · 3m
 *
 * Names carry the sentence in medium weight; the rest is quiet. Comfortable
 * rows have a 28px mark column and wrap a long sentence onto a second line,
 * with the time staying beside the first. Compact rows hang off a thin rail,
 * stay on one line (the full text is the row's title) and put the time
 * inline after the sentence.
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
  expandable = false,
  detailId,
  threaded = false,
  similarCount = 0,
  similarOpen = false,
  runKey,
  onToggleSimilar,
  className,
}: ActivityItemProps) {
  const compact = density === 'compact'
  const { currentUser, showSystemDetails: systemDetails } = useActivityStable()
  // Hover text keeps the viewer's name; the button is named as the row reads
  // ("You updated …"). Both name automation as the row does ("Datum").
  const text = summaryPlainText(activity, { systemDetails })
  const spoken = currentUser ? summaryPlainText(activity, { currentUser, systemDetails }) : text
  // Content sits above the stretched button and lets clicks fall through.
  const passThrough = onOpen ? 'pointer-events-none relative' : 'relative'
  const detected = verb ? detectVerb(activity.spec?.summary) : undefined
  const verbLabel = detected
    ? (detected.word ? detected.word.charAt(0).toUpperCase() + detected.word.slice(1) : VERB_LABELS[detected.verb])
    : undefined

  const openButton = onOpen && (
    <button
      type="button"
      className="focus-visible:ring-ring absolute inset-0 cursor-pointer rounded-md focus-visible:ring-2 focus-visible:outline-none"
      aria-label={`Show details: ${spoken || 'activity'}`}
      // In place, the button is a disclosure; otherwise it opens the sheet.
      {...(expandable
        ? { 'aria-expanded': selected, 'aria-controls': selected ? detailId : undefined }
        : { 'aria-haspopup': 'dialog' as const })}
      title={compact ? text : undefined}
      data-slot="activity-item-open"
      onClick={() => onOpen(activity)}
    />
  )
  const similarToggle = similarCount > 0 && onToggleSimilar && runKey !== undefined && (
    <button
      type="button"
      aria-expanded={similarOpen}
      data-slot="activity-run-toggle"
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring pointer-events-auto relative shrink-0 cursor-pointer rounded-sm text-xs whitespace-nowrap tabular-nums transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
      onClick={event => onToggleSimilar(runKey, event.detail > 0)}
    >
      {similarOpen ? 'Hide similar' : `+${similarCount} similar`}
    </button>
  )
  const rowClass = cn(
    'group/row relative flex rounded-md',
    'transition-colors duration-150 ease-out',
    onOpen && 'hover:bg-foreground/[0.03]',
    'data-[state=selected]:bg-foreground/[0.05]',
  )

  if (compact) {
    return (
      <div
        data-slot="activity-item"
        data-density={density}
        data-state={selected ? 'selected' : undefined}
        className={cn(
          rowClass,
          'items-center gap-2.5 px-2 py-1.5',
          // Compact rows hang off a thin rail that runs from one mark to the next.
          actor && 'before:bg-border before:absolute before:top-[calc(50%+11px)] before:left-[calc(0.5rem+7.5px)] before:h-[calc(100%-22px)] before:w-px [article:last-child_&]:before:hidden',
          className,
        )}
      >
        {openButton}
        {actor && (
          <span className={cn(passThrough, 'flex shrink-0')}>
            <ActivityActor activity={activity} size="sm" />
          </span>
        )}
        <p className={cn(passThrough, 'min-w-0 truncate text-sm leading-5')} title={onOpen ? undefined : text}>
          <ActivitySummaryText activity={activity} links={links} />
        </p>
        {timestamp && (
          <span className={cn(passThrough, '-ml-1 flex shrink-0')}>
            <ActivityTime activity={activity} mode={timestamp} prefix="· " />
          </span>
        )}
        {similarToggle}
        {verbLabel && <span className={cn(passThrough, VERB_CHIP)} data-slot="activity-verb">{verbLabel}</span>}
        {filterActions && (
          <span className="relative -my-1 ml-auto flex shrink-0 items-center">
            <ActivityRowActions activity={activity} />
          </span>
        )}
      </div>
    )
  }

  return (
    <div
      data-slot="activity-item"
      data-density={density}
      data-state={selected ? 'selected' : undefined}
      data-threaded={threaded ? '' : undefined}
      className={cn(rowClass, 'items-start gap-3 px-3 py-1.5', className)}
    >
      {openButton}
      {actor && (threaded
        // The mark column stays, empty: the thread's header holds the mark.
        ? <span aria-hidden className="w-7 shrink-0" />
        : (
            <span className={cn(passThrough, 'flex shrink-0')}>
              <ActivityActor activity={activity} size="lg" interfaceBadge={via} />
            </span>
          ))}
      {/*
        20px lines centred on the 28px mark; a long sentence wraps beneath its first line.
        Narrow, the time goes under the sentence so the sentence gets the width.
      */}
      <div className="flex min-w-0 flex-1 flex-col @lg/activity:flex-row @lg/activity:items-start">
        <p className={cn(passThrough, 'min-w-0 flex-1 py-1 text-sm leading-5 [overflow-wrap:anywhere]')}>
          <ActivitySummaryText activity={activity} links={links} omitActor={threaded} />
          {similarToggle && (
            <>
              {' '}
              <span className="ml-1 inline-flex">{similarToggle}</span>
            </>
          )}
        </p>
        {(verbLabel || timestamp || (expandable && onOpen) || (via && !threaded)) && (
          <span className={cn(passThrough, '-mt-1 flex shrink-0 items-center gap-1.5 pb-1 @lg/activity:mt-0 @lg/activity:h-7 @lg/activity:pb-0 @lg/activity:pl-2')}>
            {verbLabel && <span className={VERB_CHIP} data-slot="activity-verb">{verbLabel}</span>}
            {/* How it was made, beside the time (a thread's header says it once for its rows). */}
            {via && !threaded && <ActivityInterfaceTag activity={activity} className="@lg/activity:mr-1" />}
            {timestamp && <ActivityTime activity={activity} mode={timestamp} className="@lg/activity:min-w-8 @lg/activity:text-right" />}
            {expandable && onOpen && (
              <Icon
                icon={ChevronDown}
                size={14}
                aria-hidden
                data-slot="activity-item-chevron"
                // Narrow, the whole row is the tap target; the chevron would only take width.
                className={cn('text-muted-foreground hidden transition-transform duration-150 ease-out motion-reduce:transition-none @lg/activity:block', selected && 'rotate-180')}
              />
            )}
          </span>
        )}
      </div>
      {filterActions && (
        <span className="relative -mr-1 flex h-7 shrink-0 items-center">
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
