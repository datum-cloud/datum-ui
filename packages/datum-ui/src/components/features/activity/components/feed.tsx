'use client'

import type { Transition } from 'motion/react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Activity } from '../types'
import type { ActivityCollapseMode, CollapsedActivityRow } from '../utils/collapse'
import type { ActivityResourceGroup } from '../utils/group'
import type { ActivityThread } from '../utils/thread'
import type { ActivityDensity, ActivityDetailMode, ActivityTimestampMode } from './types'
import { ArrowUp, RefreshCw, TriangleAlert } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Icon } from '../../../icons/icon-wrapper'
import { collapseRuns, limitByRows } from '../utils/collapse'
import { actorIdentity, CURRENT_USER_LABELS, isCurrentUserActor } from '../utils/current-user'
import { groupByDay, groupByDayAndResource } from '../utils/group'
import { interfaceLabel } from '../utils/interface'
import { activityIdentity, newActivitiesLabel } from '../utils/live'
import { actorLabel, actorSecondary } from '../utils/summary'
import { spansTenants, THREAD_PREVIEW_ROWS, threadRows } from '../utils/thread'
import { ActivityActor } from './actor'
import { useActivity, useActivityStable, useRegisterPart } from './context'
import { ActivityInlineDetail } from './detail'
import { ActivityItem } from './item'
import { enterLiveItem, fadeIn, fadeOutHighlight, inlineDetailTransition, prefersReducedMotion } from './motion'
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
        // Sticky, so it must be opaque. It paints the host's surface: set
        // --activity-surface when the feed sits on something other than the
        // page background (a card, a panel).
        'sticky top-0 z-1 bg-(--activity-surface,var(--background)) font-medium',
        compact
          ? 'text-muted-foreground px-2 pt-3 pb-1.5 text-xs'
          : 'text-foreground px-3 py-2 text-sm',
      )}
    >
      {label}
    </Heading>
  )
}

/** Who a thread is by and through what, once, above its rows. */
function ThreadHeader({ activity, actor, via, tenant }: {
  activity: Activity
  actor: boolean
  via: boolean
  /** Named when the feed's rows belong to more than one tenant. */
  tenant: boolean
}) {
  const { currentUser, showSystemDetails } = useActivityStable()
  const display = { systemDetails: showSystemDetails }
  const you = isCurrentUserActor(activity, currentUser)
  const type = activity.spec?.interface?.type
  // The console is the default, so not worth saying (as in a row's sentence).
  const through = via && type && type !== 'console' ? interfaceLabel({ type }) : undefined
  const tenantName = tenant ? activity.spec?.tenant?.name : undefined
  return (
    <div className="flex items-start gap-3 px-3 py-1.5" data-slot="activity-thread-header">
      {actor && <ActivityActor activity={activity} size="lg" interfaceBadge={via} />}
      <p className="min-w-0 flex-1 py-1 text-sm leading-5 [overflow-wrap:anywhere]">
        <span className="text-foreground font-medium" title={you ? actorIdentity(activity) : actorSecondary(activity, display)}>
          {you ? CURRENT_USER_LABELS.subject : actorLabel(activity, display)}
        </span>
        {through && <span className="text-muted-foreground">{` ${through}`}</span>}
        {tenantName && (
          <>
            <span className="text-muted-foreground"> in </span>
            <span className="text-foreground font-medium">{tenantName}</span>
          </>
        )}
      </p>
    </div>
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
        className="text-muted-foreground flex min-h-12 flex-wrap items-center justify-center gap-3 text-xs"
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
  // The same height as the "End of activity" line that replaces it, so the
  // end of the list doesn't move when the last page lands.
  return (
    <div ref={ref} className="flex h-12 items-center justify-center" data-slot="activity-load-more" aria-busy={loading || undefined}>
      <Button type="secondary" theme="borderless" size="xs" loading={loading} onClick={loadMore}>
        {loading ? 'Loading more' : 'Load more'}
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

/**
 * Grows an inline detail open and shrinks it closed. While it leaves it is
 * inert and hidden from assistive tech, and gives up the detail's id, so the
 * row opening next is the only detail anyone can reach.
 */
function InlineDetailMotion({ transition, children }: {
  transition: Transition
  children: (present: boolean) => ReactNode
}) {
  const present = useIsPresent()
  return (
    <motion.div
      data-slot="activity-inline-detail-motion"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={transition}
      // Clipped so the height can animate. The detail's own padding leaves
      // room for focus rings, and its menus and tooltips render in portals.
      className="overflow-hidden"
      inert={!present}
      aria-hidden={present ? undefined : true}
    >
      {children(present)}
    </motion.div>
  )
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
  /**
   * How a change was made, when it wasn't the console: a badge on the mark's
   * corner and a tag beside the time (">_ CLI"), or "via CLI" in a thread's
   * header (comfortable only). Default true.
   */
  'via'?: boolean
  /**
   * Gather consecutive rows by the same actor through the same interface
   * under one header, without repeating the mark; a thread shows its first
   * four rows, then "Show N more". Comfortable feeds only, and never while
   * grouped by resource. Default true.
   */
  'threads'?: boolean
  /**
   * Where a row's detail opens. `sheet`: in `<Activity.Detail />`, when one
   * is mounted (otherwise rows only call `onItemClick`). `inline`: in place
   * beneath the row, one at a time; rows get a chevron and no sheet is
   * needed. Default `sheet`; `Activity.Explorer` uses `inline`.
   */
  'detail'?: ActivityDetailMode
  /** Show the raw Activity JSON in an inline detail. Staff and provider surfaces only. Default false. */
  'rawObject'?: boolean
  /** Fold runs of similar events. Default: Root's `collapse`, else `system` (comfortable) or `all` (compact). */
  'collapse'?: ActivityCollapseMode
  /**
   * Default `relative`: "5m" / "2h" under Today and the time of day
   * ("14:32") under earlier day headers, which already give the date.
   * Without day headers, compact, or grouped by resource it stays compact
   * ("3m", then a short date).
   */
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
  threads = true,
  detail = 'sheet',
  rawObject = false,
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
    selectedActivity,
    selectedStatus,
    selectActivity,
    hasActiveFilters,
    clearFilters,
    mounted,
  } = useActivity()
  const { registerTopVisible, showSystemDetails: systemDetails } = useActivityStable()
  // Folding and threading treat automation as one actor unless staff asked for detail.
  const display = useMemo(() => ({ systemDetails }), [systemDetails])
  const compact = density === 'compact'
  const inline = detail === 'inline'
  // An inline feed is its own detail: Root looks up a shared link's activity for it.
  useRegisterPart('detail', inline)
  const threaded = threads && !compact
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
  const [openThreads, setOpenThreads] = useState<ReadonlySet<string>>(() => new Set())

  // `limit` counts visible rows (after folding), not fetched activities.
  const items = useMemo(
    () => limitByRows(feed.activities, collapse, limit, undefined, display),
    [feed.activities, collapse, limit, display],
  )
  // Grouping only reruns when the rows or the layout change, not on every tick.
  const resourceSections = useMemo(() => (grouped ? groupByDayAndResource(items) : null), [grouped, items])
  const daySections = useMemo(
    () => (!grouped && showDays ? groupByDay(items).map(s => ({ ...s, rows: collapseRuns(s.items, collapse, undefined, display) })) : null),
    [grouped, showDays, items, collapse, display],
  )
  const flatRows = useMemo(
    () => (!grouped && !showDays ? collapseRuns(items, collapse, undefined, display) : null),
    [grouped, showDays, items, collapse, display],
  )
  const multiTenant = useMemo(() => threaded && spansTenants(items), [threaded, items])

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
      // In place the row is a disclosure: a second click closes it.
      if (inline)
        selectActivity(activity.metadata?.name === selectedName ? null : activity)
      else if (mounted.detail)
        selectActivity(activity)
    }
  })
  const open = useCallback((activity: Activity) => openRef.current(activity), [])
  const clickable = inline || mounted.detail || !!onItemClick
  const detailId = `${baseId}-detail`
  const reduceMotion = useReducedMotion()
  const detailTransition = inlineDetailTransition(!!reduceMotion)
  const isSelected = (activity: Activity) => !!selectedName && activity.metadata?.name === selectedName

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

  // A folded run or a thread's hidden rows open by themselves when they hold
  // the open activity (a shared link, say), so its detail has a row to sit under.
  const holdsSelected = (row: CollapsedActivityRow) => !!selectedName && inline && row.rest.some(isSelected)
  const runOpen = (row: CollapsedActivityRow) => expandedRuns.has(row.key) || holdsSelected(row)
  const rowCount = (row: CollapsedActivityRow) => 1 + (runOpen(row) ? row.rest.length : 0)

  interface RowOptions {
    density?: ActivityDensity
    timestamp?: ActivityTimestampMode
    /** The row sits under a thread header. */
    threaded?: boolean
    run?: CollapsedActivityRow
  }

  const renderItem = (activity: Activity, options: RowOptions = {}) => (
    <ActivityItem
      activity={activity}
      density={options.density ?? density}
      actor={actor}
      verb={verb}
      via={via}
      timestamp={options.timestamp ?? timestamp}
      filterActions={actions}
      onOpen={clickable ? open : undefined}
      selected={isSelected(activity)}
      expandable={inline}
      detailId={inline ? detailId : undefined}
      threaded={options.threaded}
      similarCount={options.run?.rest.length}
      similarOpen={options.run ? runOpen(options.run) : undefined}
      runKey={options.run?.key}
      onToggleSimilar={options.run ? toggleRun : undefined}
    />
  )

  /**
   * The open row's detail, beneath it and in line with its sentence. It grows
   * open and shrinks closed (height and opacity); a detail that is open on
   * load (a shared link) just appears.
   */
  const renderInlineDetail = (activity: Activity, rowDensity: ActivityDensity = density) => inline && (
    <AnimatePresence initial={false}>
      {isSelected(activity) && (
        <InlineDetailMotion key="detail" transition={detailTransition}>
          {present => (
            // In line with the sentence; on a phone it takes the row's full width instead.
            <div className={cn('pb-2', rowDensity === 'compact' ? 'pr-2' : 'pr-3', !actor ? 'pl-3' : rowDensity === 'compact' ? 'pl-[2.125rem]' : 'pl-3 sm:pl-[3.25rem]')}>
              <ActivityInlineDetail id={present ? detailId : undefined} activity={activity} rawObject={rawObject} filterActions={actions} />
            </div>
          )}
        </InlineDetailMotion>
      )}
    </AnimatePresence>
  )

  /** One run: its head (with "+N similar" inside) and, when open, the rows folded under it. */
  const renderRun = (row: CollapsedActivityRow, position: { pos: number }, setSize: number, options: RowOptions = {}) => {
    const headId = rowId(row.head)
    return [
      <Article key={headId} activity={row.head} pos={++position.pos} setSize={setSize} enterIndex={feed.freshIds.get(headId)}>
        {renderItem(row.head, { ...options, run: row.rest.length > 0 ? row : undefined })}
        {renderInlineDetail(row.head)}
      </Article>,
      ...(runOpen(row)
        ? row.rest.map(a => (
            <Article key={rowId(a)} activity={a} pos={++position.pos} setSize={setSize} fade={runs.fade.has(row.key)}>
              {renderItem(a, options)}
              {renderInlineDetail(a)}
            </Article>
          ))
        : []),
    ]
  }

  const toggleThread = (key: string) => setOpenThreads((current) => {
    const next = new Set(current)
    if (!next.delete(key))
      next.add(key)
    return next
  })

  /** A thread: its header once, then its rows on a rail, four at first. */
  const renderThread = (thread: ActivityThread, shown: CollapsedActivityRow[], expanded: boolean, position: { pos: number }, setSize: number, options: RowOptions) => {
    const hidden = thread.rows.length - shown.length
    return (
      <div key={`thread-${thread.key}`} className="relative" data-slot="activity-thread">
        <ThreadHeader activity={thread.head} actor={actor} via={via} tenant={multiTenant} />
        {actor && <span aria-hidden className="bg-border absolute top-[2.375rem] bottom-1.5 left-[calc(0.75rem+13.5px)] w-px" />}
        {shown.flatMap(row => renderRun(row, position, setSize, { ...options, threaded: true }))}
        {(hidden > 0 || expanded) && (
          <div className="flex gap-3 px-3">
            {actor && <span aria-hidden className="w-7 shrink-0" />}
            <button
              type="button"
              aria-expanded={expanded}
              data-slot="activity-thread-toggle"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring h-7 cursor-pointer rounded-sm text-xs tabular-nums transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
              onClick={() => toggleThread(thread.key)}
            >
              {expanded ? 'Show less' : `Show ${hidden} more`}
            </button>
          </div>
        )}
      </div>
    )
  }

  /** Articles for one feed: single rows and threads, with any expanded rows. */
  const renderRuns = (rows: CollapsedActivityRow[], last: boolean, complete: boolean, options: RowOptions = {}) => {
    const groups = (threaded ? threadRows(rows, display) : rows.map(row => ({ key: row.key, head: row.head, rows: [row] }))).map((thread) => {
      const isThread = thread.rows.length > 1
      const long = thread.rows.length > THREAD_PREVIEW_ROWS
      const expanded = long && (openThreads.has(thread.key) || thread.rows.slice(THREAD_PREVIEW_ROWS).some(row => isSelected(row.head) || holdsSelected(row)))
      const shown = long && !expanded ? thread.rows.slice(0, THREAD_PREVIEW_ROWS) : thread.rows
      return { thread, isThread, expanded, shown }
    })
    const total = groups.reduce((n, group) => n + group.shown.reduce((m, row) => m + rowCount(row), 0), 0)
    // Unknown while more can load, or while some of a thread's rows are held back.
    const setSize = (complete || !last) && groups.every(group => group.shown.length === group.thread.rows.length) ? total : -1
    const position = { pos: 0 }
    return groups.flatMap(group => group.isThread
      ? [renderThread(group.thread, group.shown, group.expanded, position, setSize, options)]
      : renderRun(group.shown[0]!, position, setSize, options))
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
      <div key={section.key} className={cn('group/day', !compact && 'not-first:mt-5')}>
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
                      {renderInlineDetail(a, 'compact')}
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
      // The header gives the date, so earlier days only need the time of day.
      const time: ActivityTimestampMode = timestamp === 'relative' && !compact && section.key !== 'today' ? 'clock' : timestamp
      return (
        <div key={section.key} className={cn('group/day', !compact && 'not-first:mt-5')}>
          <DayHeader id={labelId} label={section.label} compact={compact} level={level} />
          <div className={rowsClass} {...feedProps({ labelledBy: labelId }, last)}>
            {renderRuns(section.rows, last, complete, { timestamp: time })}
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
  // Nothing to show yet: a first load, or a new query after one that found nothing.
  if ((feed.isLoading || feed.isStale) && !hasRows)
    body = <ActivitySkeleton rows={limit} density={density} dayHeader={showDays} thread={threaded && !grouped} />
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
    // Articles in a thread sit one level down, inside the thread's block.
    const articles = [...rootRef.current.querySelectorAll<HTMLElement>('[role=feed] article')]
    const next = articles[articles.indexOf(current) + (event.key === 'PageDown' ? 1 : -1)]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  // The open activity isn't among the rows (a shared link to something
  // older, or a filter change dropped it): show it on its own above the list.
  const linked = inline && !!selectedName && !feed.isLoading && !items.some(isSelected)

  const refreshing = feed.isFetching && hasRows
  // The rows are another query's: keep them, dimmed, until the new ones land.
  const stale = feed.isStale && hasRows
  const showFooter = !!viewAll || !!children
  const showLoadMore = pagingMode !== 'none' && hasRows && (feed.hasMore || !!feed.loadMoreError)
  // Say so when the reader has reached the last page of a paged feed.
  const showEnd = pagingMode !== 'none' && hasRows && !feed.hasMore && !feed.loadMoreError && !feed.isFetching

  return (
    <div
      ref={rootRef}
      data-slot="activity-feed"
      data-density={density}
      // A container, so rows lay out for the width the feed gets (a phone, a side panel), not the window's.
      className={cn('@container/activity relative flex flex-col', className)}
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
        // Not for the first 150ms: a quick answer shows no progress at all.
        <div
          role="progressbar"
          aria-label="Updating results"
          data-slot="activity-progress"
          className="animate-in fade-in-0 absolute inset-x-0 top-0 z-2 h-0.5 [animation-delay:150ms] [animation-fill-mode:backwards] motion-reduce:animate-none"
        >
          <div className="bg-foreground/20 h-full animate-pulse rounded-full motion-reduce:animate-none" />
        </div>
      )}
      {linked && (
        <div className="mb-2 rounded-md border py-1" data-slot="activity-linked" aria-label="Open activity">
          {selectedActivity
            ? (
                <>
                  {renderItem(selectedActivity, { timestamp: timestamp === 'relative' ? 'absolute' : timestamp })}
                  {renderInlineDetail(selectedActivity)}
                </>
              )
            : (
                <div className="flex items-center gap-3 pr-3">
                  {selectedStatus === 'not-found'
                    ? (
                        <span className="text-muted-foreground min-w-0 flex-1 px-3 py-2.5 text-sm">
                          Activity not found. It may be older than the retention window, or you may not have access to it.
                        </span>
                      )
                    // A row is on its way: hold its place with one shaped like it.
                    : <ActivitySkeleton rows={1} density={density} dayHeader={false} className="min-w-0 flex-1" />}
                  <Button type="secondary" theme="borderless" size="xs" onClick={() => selectActivity(null)}>Dismiss</Button>
                </div>
              )}
        </div>
      )}
      <div
        data-fetching={refreshing ? '' : undefined}
        data-stale={stale ? '' : undefined}
        aria-busy={refreshing || feed.isLoading || feed.isStale || undefined}
        // Dimming waits 150ms too, and lifts at once when the rows arrive.
        className="transition-opacity duration-200 ease-out data-[stale]:opacity-50 data-[stale]:delay-150 motion-reduce:transition-none"
        data-slot="activity-feed-body"
      >
        {body}
      </div>
      {showLoadMore && <LoadMore infinite={pagingMode === 'infinite'} />}
      {showEnd && (
        <p className="text-muted-foreground flex h-12 items-center justify-center text-xs" data-slot="activity-end">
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
