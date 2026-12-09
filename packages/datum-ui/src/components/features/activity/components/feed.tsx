'use client'

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Activity } from '../types'
import type { ActivityCollapseMode, CollapsedActivityRow } from '../utils/collapse'
import type { ActivityResourceGroup } from '../utils/group'
import type { ActivityDensity, ActivityTimestampMode } from './types'
import { ArrowUp, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Icon } from '../../../icons/icon-wrapper'
import { collapseRuns, limitByRows } from '../utils/collapse'
import { groupByDay, groupByDayAndResource } from '../utils/group'
import { activityIdentity, newActivitiesLabel } from '../utils/live'
import { useActivity, useActivityStable } from './context'
import { ActivityItem } from './item'
import { enterLiveItem, fadeIn, fadeOutHighlight, prefersReducedMotion } from './motion'
import { ActivityAnchor } from './parts'
import { ActivityEmpty, ActivityError, ActivitySkeleton } from './states'
import { ActivityViewAll } from './view-all'

/** Nearest scrollable ancestor, or null for the window. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight)
      return node
  }
  return null
}

const rowId = (activity: Activity) => activityIdentity(activity) ?? ''

/** One feed article; plays the live-arrival entrance once, when it first appears. */
function Article({
  activity,
  pos,
  setSize,
  enterIndex,
  fade,
  children,
}: {
  activity: Activity
  pos: number
  setSize: number
  /** Stagger index when the row is a fresh live arrival. */
  enterIndex?: number
  /** Fade in (a revealed similar row). */
  fade?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const highlightRef = useRef<HTMLSpanElement>(null)
  const [fresh] = useState(enterIndex !== undefined)
  useLayoutEffect(() => {
    if (enterIndex !== undefined) {
      enterLiveItem(ref.current, enterIndex)
      fadeOutHighlight(highlightRef.current, enterIndex)
    }
    else if (fade) {
      fadeIn(ref.current)
    }
    // Mount only: a row animates once, when it first appears.
    // eslint-disable-next-line react/exhaustive-deps
  }, [])
  return (
    <article
      ref={ref}
      // Focusable for the feed pattern (Page Up / Page Down) and focus moves.
      tabIndex={-1}
      className="focus-visible:ring-ring relative rounded-md focus-visible:ring-2 focus-visible:outline-none"
      aria-posinset={pos}
      aria-setsize={setSize}
      data-id={rowId(activity)}
      data-activity={activity.metadata?.name}
    >
      {fresh && (
        <span
          ref={highlightRef}
          aria-hidden
          className="bg-success/10 pointer-events-none absolute inset-0 rounded-md opacity-0"
        />
      )}
      {children}
    </article>
  )
}

function DayHeader({ id, label, compact, level }: {
  id?: string
  label: string
  compact: boolean
  level: 2 | 3
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <Heading
      id={id}
      data-slot="activity-day-header"
      className={cn(
        'bg-background text-muted-foreground sticky top-0 z-1 pb-1.5 text-xs font-medium',
        compact ? 'px-2 pt-3' : 'px-3 pt-5',
      )}
    >
      {label}
    </Heading>
  )
}

function GroupHeader({ group }: { group: ActivityResourceGroup }) {
  const { resolveLink } = useActivityStable()
  const head = group.activities[0]!
  const kind = group.resource.kind?.trim()
  const link = resolveLink?.({ resource: group.resource, activity: head })
  return (
    <div className="flex items-baseline gap-1.5 px-3 pt-2 pb-1 text-sm" data-slot="activity-group-header">
      {kind && <span className="text-muted-foreground shrink-0">{kind}</span>}
      <span className="min-w-0 truncate font-medium">
        {link ? <ActivityAnchor link={link}>{group.displayName}</ActivityAnchor> : group.displayName}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {'· '}
        {group.activities.length}
        {' '}
        {group.activities.length === 1 ? 'change' : 'changes'}
      </span>
    </div>
  )
}

/**
 * "Load more" button; with `infinite` it also fires when scrolled near. One
 * observer for the component's life; it stops auto-loading while a page has
 * failed and shows the error with Retry instead.
 */
function LoadMore({ infinite }: { infinite: boolean }) {
  const { feed } = useActivity()
  const { isFetchingMore: loading, loadMoreError: error, loadMore } = feed
  const ref = useRef<HTMLDivElement>(null)
  const visibleRef = useRef(false)
  const stateRef = useRef({ loading, error, loadMore })
  useLayoutEffect(() => {
    stateRef.current = { loading, error, loadMore }
  })

  useEffect(() => {
    if (!infinite || !ref.current || typeof IntersectionObserver === 'undefined')
      return
    const observer = new IntersectionObserver((entries) => {
      visibleRef.current = entries.some(e => e.isIntersecting)
      const { loading: busy, error: failed, loadMore: load } = stateRef.current
      if (visibleRef.current && !busy && !failed)
        load()
    }, { rootMargin: '200px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [infinite])

  // A page landed while the sentinel is still in view: keep going.
  useEffect(() => {
    if (infinite && !loading && !error && visibleRef.current)
      stateRef.current.loadMore()
  }, [infinite, loading, error])

  if (error) {
    return (
      <div
        ref={ref}
        role="alert"
        data-slot="activity-load-more-error"
        className="text-muted-foreground flex flex-wrap items-center justify-center gap-3 py-3 text-xs"
      >
        <span>
          Couldn&apos;t load more activity
          {error.message ? `: ${error.message}` : '.'}
        </span>
        <Button type="secondary" theme="outline" size="xs" loading={loading} onClick={loadMore}>
          Retry
        </Button>
      </div>
    )
  }
  return (
    <div ref={ref} className="flex justify-center py-3" data-slot="activity-load-more">
      <Button type="secondary" theme="borderless" size="xs" loading={loading} onClick={loadMore}>
        {loading ? 'Loading' : 'Load more'}
      </Button>
    </div>
  )
}

export interface ActivityFeedViewAll {
  href?: string
  onClick?: (event: MouseEvent<HTMLElement>) => void
  /** Default "View all activity". */
  label?: string
}

export interface ActivityFeedProps {
  /** `comfortable` for pages, `compact` for panels and narrow columns. Default `comfortable`. */
  'density'?: ActivityDensity
  /**
   * Show at most this many rows (after folding runs) and no paging. Lower
   * Root's `pageSize` to match, so it doesn't fetch more than it shows.
   */
  'limit'?: number
  /** Today / Yesterday / Mon, Oct 27 section headers. Default: comfortable only. */
  'dayHeaders'?: boolean
  /** How more pages load: on scroll, a button, or not at all. Default: `infinite` (comfortable), `button` (compact), `none` with `limit`. */
  'paging'?: 'infinite' | 'button' | 'none'
  /** Actor avatars. Default true. */
  'actor'?: boolean
  /** Verb chip per row. Default false: the summary already says it. */
  'verb'?: boolean
  /** "via CLI" / "via Terraform" before the time on wide rows (never for Console). Default true. */
  'via'?: boolean
  /** Fold runs of similar events. Default: Root's `collapse`, else `system` (comfortable) or `all` (compact). */
  'collapse'?: ActivityCollapseMode
  /** Default `relative`. */
  'timestamp'?: ActivityTimestampMode
  /** "Only this" / "Exclude" menu per row. Default: when filters are on screen. */
  'filterActions'?: boolean
  /** Called when a row is clicked, as well as opening the detail (when one is mounted). */
  'onItemClick'?: (activity: Activity) => void
  /** A "View all" link under the list (or put `<Activity.ViewAll />` in `children`). */
  'viewAll'?: ActivityFeedViewAll
  /** Replaces the default empty state. */
  'emptyState'?: ReactNode
  /** Day header level: 2 under a page title, 3 inside cards. Default: 2 comfortable, 3 compact. */
  'headingLevel'?: 2 | 3
  /** Accessible name of the feed. Default "Activity". */
  'aria-label'?: string
  'className'?: string
  /** Footer content, e.g. `<Activity.ViewAll />`. */
  'children'?: ReactNode
}

/**
 * The activity list: day sections, resource groups, folded runs, paging,
 * live arrivals and every loading / empty / error state.
 *
 * Accessibility: each section is a `role="feed"` (busy while a page loads),
 * each row an `<article>` with its position; Page Up / Page Down move
 * between rows. New arrivals are announced politely. While the reader is
 * scrolled down, arrivals wait behind an "N new" pill instead of moving the
 * list under them.
 */
export function ActivityFeed({
  density = 'comfortable',
  limit,
  dayHeaders,
  paging,
  actor = true,
  verb = false,
  via = true,
  collapse: collapseProp,
  timestamp = 'relative',
  filterActions,
  onItemClick,
  viewAll,
  emptyState,
  headingLevel,
  'aria-label': ariaLabel = 'Activity',
  className,
  children,
}: ActivityFeedProps) {
  const {
    feed,
    groupByResource: grouped,
    collapse: collapseMode,
    selectedName,
    selectActivity,
    hasActiveFilters,
    clearFilters,
    mounted,
  } = useActivity()
  const { registerTopVisible } = useActivityStable()
  const compact = density === 'compact'
  const showDays = dayHeaders ?? !compact
  const level = headingLevel ?? (compact ? 3 : 2)
  const pagingMode = limit !== undefined ? 'none' : (paging ?? (compact ? 'button' : 'infinite'))
  const actions = filterActions ?? mounted.filters
  // Compact feeds merge every run of similar events; pages only system ones.
  const collapse = grouped ? 'none' : (collapseProp ?? collapseMode ?? (compact ? 'all' : 'system'))

  const rootRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  // Expanded runs, and which of them fade their rows in (pointer reveals do,
  // keyboard reveals don't animate).
  const [runs, setRuns] = useState<{ open: ReadonlySet<string>, fade: ReadonlySet<string> }>(
    () => ({ open: new Set(), fade: new Set() }),
  )
  const expandedRuns = runs.open

  // `limit` counts visible rows (after folding), not fetched activities.
  const items = useMemo(
    () => limitByRows(feed.activities, collapse, limit),
    [feed.activities, collapse, limit],
  )
  // Grouping only reruns when the rows or the layout change, not on every tick.
  const resourceSections = useMemo(() => (grouped ? groupByDayAndResource(items) : null), [grouped, items])
  const daySections = useMemo(
    () => (!grouped && showDays ? groupByDay(items).map(s => ({ ...s, rows: collapseRuns(s.items, collapse) })) : null),
    [grouped, showDays, items, collapse],
  )
  const flatRows = useMemo(() => (!grouped && !showDays ? collapseRuns(items, collapse) : null), [grouped, showDays, items, collapse])

  // --- live: hold arrivals while the top is out of view -------------------------

  // Visible means inside the nearest scroll container's box and the viewport,
  // measured directly so it's right at arrival time even when observer
  // callbacks lag (background tabs throttle IntersectionObserver).
  const topVisible = useCallback(() => {
    const el = topRef.current
    if (!el)
      return true
    const rect = el.getBoundingClientRect()
    let top = 0
    let bottom = window.innerHeight
    const parent = scrollParent(el)
    if (parent) {
      const box = parent.getBoundingClientRect()
      top = Math.max(top, box.top)
      bottom = Math.min(bottom, box.bottom)
    }
    return rect.bottom >= top && rect.top <= bottom
  }, [])

  useEffect(() => registerTopVisible(topVisible), [registerTopVisible, topVisible])

  // Reveal held arrivals once the reader is back at the top.
  const showPending = feed.showPending
  const pendingRef = useRef(feed.pendingCount)
  useLayoutEffect(() => {
    pendingRef.current = feed.pendingCount
  })
  useEffect(() => {
    const el = topRef.current
    if (!el)
      return
    let observed: boolean | undefined
    const check = () => {
      // Measuring walks the tree; skip it on scrolls with nothing held.
      if (pendingRef.current === 0)
        return
      const atTop = observed === false ? false : topVisible()
      if (atTop)
        showPending()
    }
    const observer = typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver((entries) => {
          observed = entries.some(e => e.isIntersecting)
          check()
        })
    observer?.observe(el)
    window.addEventListener('scroll', check, { passive: true, capture: true })
    return () => {
      observer?.disconnect()
      window.removeEventListener('scroll', check, { capture: true })
    }
  }, [showPending, topVisible])

  const focusArticle = (id: string | undefined) => {
    if (!id)
      return
    // After the revealed rows render.
    setTimeout(() => {
      rootRef.current
        ?.querySelector<HTMLElement>(`article[data-id="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true })
    }, 50)
  }

  const onPillClick = (event: MouseEvent<HTMLButtonElement>) => {
    const first = showPending()
    // Keyboard activation (detail 0) jumps; a click scrolls smoothly.
    const smooth = event.detail > 0 && !prefersReducedMotion()
    topRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    focusArticle(first)
  }

  // --- rows -------------------------------------------------------------------

  // Stable, so memoised rows don't re-render on every tick.
  const openRef = useRef<(activity: Activity) => void>(() => {})
  useLayoutEffect(() => {
    openRef.current = (activity: Activity) => {
      onItemClick?.(activity)
      if (mounted.detail)
        selectActivity(activity)
    }
  })
  const open = useCallback((activity: Activity) => openRef.current(activity), [])
  const clickable = mounted.detail || !!onItemClick

  // Stable, so it doesn't defeat the rows' memo.
  const toggleRun = useCallback((key: string, byPointer: boolean) => {
    setRuns((current) => {
      const open = new Set(current.open)
      const fade = new Set(current.fade)
      if (open.has(key)) {
        open.delete(key)
        fade.delete(key)
      }
      else {
        open.add(key)
        if (byPointer)
          fade.add(key)
        else
          fade.delete(key)
      }
      return { open, fade }
    })
  }, [])

  const renderItem = (activity: Activity, overrides?: { density?: ActivityDensity }, run?: CollapsedActivityRow) => (
    <ActivityItem
      activity={activity}
      density={overrides?.density ?? density}
      actor={actor}
      verb={verb}
      via={via}
      timestamp={timestamp}
      filterActions={actions}
      onOpen={clickable ? open : undefined}
      selected={!!selectedName && activity.metadata?.name === selectedName}
      similarCount={run?.rest.length}
      similarOpen={run ? expandedRuns.has(run.key) : undefined}
      runKey={run?.key}
      onToggleSimilar={run ? toggleRun : undefined}
    />
  )

  /** Articles for one feed: run heads (with "+N similar" inside) and any expanded rows. */
  const renderRuns = (rows: CollapsedActivityRow[], last: boolean, complete: boolean) => {
    const total = rows.reduce((n, r) => n + 1 + (expandedRuns.has(r.key) ? r.rest.length : 0), 0)
    const setSize = complete || !last ? total : -1
    let pos = 0
    return rows.flatMap((row) => {
      const isOpen = expandedRuns.has(row.key)
      const headId = rowId(row.head)
      return [
        <Article key={headId} activity={row.head} pos={++pos} setSize={setSize} enterIndex={feed.freshIds.get(headId)}>
          {renderItem(row.head, undefined, row.rest.length > 0 ? row : undefined)}
        </Article>,
        ...(isOpen
          ? row.rest.map(a => (
              <Article key={rowId(a)} activity={a} pos={++pos} setSize={setSize} fade={runs.fade.has(row.key)}>
                {renderItem(a)}
              </Article>
            ))
          : []),
      ]
    })
  }

  const feedProps = (label: { labelledBy?: string, label?: string }, last: boolean) => ({
    'role': 'feed' as const,
    'aria-busy': (feed.isFetchingMore && last) || undefined,
    'aria-labelledby': label.labelledBy,
    'aria-label': label.label,
    'tabIndex': -1,
  })

  const rowsClass = 'flex flex-col'
  const complete = pagingMode === 'none' || !feed.hasMore

  let list: ReactNode
  if (resourceSections) {
    const sections = resourceSections
    list = sections.map((section, si) => (
      <div key={section.key}>
        {showDays && (
          <DayHeader
            label={section.label}
            compact={compact}
            level={level}
          />
        )}
        <div className={rowsClass}>
          {section.items.map((group, gi) => {
            const labelId = `${baseId}-g-${si}-${gi}`
            const last = si === sections.length - 1 && gi === section.items.length - 1
            return (
              <div key={group.key} className="py-1">
                <div id={labelId}><GroupHeader group={group} /></div>
                <div className="ml-1 flex flex-col" {...feedProps({ labelledBy: labelId }, last)}>
                  {group.activities.map((a, i) => (
                    <Article
                      key={rowId(a)}
                      activity={a}
                      pos={i + 1}
                      setSize={complete || !last ? group.activities.length : -1}
                      enterIndex={feed.freshIds.get(rowId(a))}
                    >
                      {renderItem(a, { density: 'compact' })}
                    </Article>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    ))
  }
  else if (daySections) {
    const sections = daySections
    list = sections.map((section, si) => {
      const labelId = `${baseId}-d-${si}`
      const last = si === sections.length - 1
      return (
        <div key={section.key}>
          <DayHeader id={labelId} label={section.label} compact={compact} level={level} />
          <div className={rowsClass} {...feedProps({ labelledBy: labelId }, last)}>
            {renderRuns(section.rows, last, complete)}
          </div>
        </div>
      )
    })
  }
  else {
    list = (
      <div className={rowsClass} {...feedProps({ label: ariaLabel }, true)}>
        {renderRuns(flatRows ?? [], true, complete)}
      </div>
    )
  }

  // --- states -----------------------------------------------------------------

  const hasRows = items.length > 0
  let body: ReactNode
  if (feed.isLoading && !hasRows)
    body = <ActivitySkeleton rows={Math.min(limit ?? 5, 5)} density={density} />
  else if (feed.error && !hasRows)
    body = <ActivityError density={density} error={feed.error} onRetry={feed.refresh} />
  else if (!hasRows)
    body = emptyState ?? <ActivityEmpty density={density} filtered={hasActiveFilters} onClearFilters={clearFilters} />
  else
    body = list

  /** APG feed pattern: Page Down / Page Up move focus between articles. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'PageDown' && event.key !== 'PageUp')
      return
    const current = (event.target as HTMLElement).closest('article')
    if (!current || !rootRef.current)
      return
    const articles = [...rootRef.current.querySelectorAll<HTMLElement>('[role=feed] > article')]
    const next = articles[articles.indexOf(current) + (event.key === 'PageDown' ? 1 : -1)]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  const refreshing = feed.isFetching && hasRows
  const showFooter = !!viewAll || !!children
  const showLoadMore = pagingMode !== 'none' && hasRows && (feed.hasMore || !!feed.loadMoreError)
  // Say so when the reader has reached the last page of a paged feed.
  const showEnd = pagingMode !== 'none' && hasRows && !feed.hasMore && !feed.loadMoreError && !feed.isFetching

  return (
    <div
      ref={rootRef}
      data-slot="activity-feed"
      data-density={density}
      className={cn('relative flex flex-col', className)}
      onKeyDown={onKeyDown}
    >
      {/* "Is the top in view" sentinel. */}
      <div ref={topRef} aria-hidden className="-mb-px h-px" />
      {feed.pendingCount > 0 && (
        // A zero-height sticky slot, so the pill never shifts the list.
        <div className="sticky top-2 z-10 flex h-0 justify-center overflow-visible">
          <button
            type="button"
            className="animate-in fade-in-0 slide-in-from-top-1 bg-background text-foreground hover:bg-muted focus-visible:ring-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs shadow-sm transition-[background-color,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97]"
            data-slot="activity-new-pill"
            onClick={onPillClick}
          >
            <Icon icon={ArrowUp} size={12} aria-hidden />
            {newActivitiesLabel(feed.pendingCount)}
          </button>
        </div>
      )}
      <span className="sr-only" role="status" aria-live="polite" data-slot="activity-announcer">
        {feed.announcement}
      </span>
      {feed.error && hasRows && (
        <div
          role="alert"
          data-slot="activity-error-banner"
          className="border-destructive/30 bg-destructive/5 text-foreground mb-2 flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs"
        >
          <Icon icon={TriangleAlert} size={14} className="text-destructive shrink-0" />
          <span className="min-w-0 truncate">
            <span className="font-medium">Refresh failed.</span>
            {' '}
            <span className="text-muted-foreground">Showing the last successful result.</span>
          </span>
          <Button type="secondary" theme="borderless" size="xs" className="ml-auto" onClick={feed.refresh}>
            <Icon icon={RefreshCw} size={12} />
            Retry
          </Button>
        </div>
      )}
      {/* Earlier results stay while a new query loads; a hairline of progress says it's pending. */}
      {refreshing && (
        <div
          role="progressbar"
          aria-label="Updating results"
          data-slot="activity-progress"
          className="bg-foreground/20 absolute inset-x-0 top-0 z-2 h-0.5 animate-pulse rounded-full"
        />
      )}
      <div data-fetching={refreshing ? '' : undefined} aria-busy={refreshing || feed.isLoading || undefined}>
        {body}
      </div>
      {showLoadMore && <LoadMore infinite={pagingMode === 'infinite'} />}
      {showEnd && (
        <p className="text-muted-foreground py-4 text-center text-xs" data-slot="activity-end">
          End of activity
        </p>
      )}
      {showFooter && (
        <div className="flex items-center gap-2 pt-2" data-slot="activity-feed-footer">
          {viewAll && <ActivityViewAll {...viewAll} />}
          {children}
        </div>
      )}
    </div>
  )
}
