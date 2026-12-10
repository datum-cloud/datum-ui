'use client'

import type { Activity, ActivityClient, ActivityFacetField, ActivityFilters, ActivityTimeRange } from '../types'
import type { ActivityCurrentUser } from '../utils/current-user'
import type { ActivityPart, ActivityStableContextValue } from './context'
import type { ActivityContextValue, ActivityFiltersChange, ActivityRootProps, ActivitySelectedStatus } from './types'
import { useCallback, useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { useControllableState } from '../../../base/hooks'
import { useActivityByName } from '../hooks/use-activity-by-name'
import { useActivityFeed } from '../hooks/use-activity-feed'
import { systemActorNames } from '../utils/actor-kind'
import { activityFilterCount, applyActivityFilterAction, DEFAULT_ACTIVITY_FILTERS, mergeActivityFilters } from '../utils/filters'
import { actorDisplayNames } from '../utils/summary'
import { DEFAULT_ACTIVITY_TIME_RANGE, isOpenEndedTimeRange } from '../utils/time-range'
import { ActivityContext, ActivityStableContext } from './context'

// Bundlers substitute `process.env.NODE_ENV` at build time.
declare const process: { env: { NODE_ENV?: string } }

let warnedNoClient = false

/** Stands in when only a precomputed `feed` is given; never called (the hooks are disabled). */
const NO_CLIENT: ActivityClient = {
  list: () => Promise.resolve({ items: [] }),
}

/** Keep `prev` while it already holds every name in `next`, so consumers see a stable set. */
function mergeSet(prev: ReadonlySet<string>, next: ReadonlySet<string>): ReadonlySet<string> {
  for (const name of next) {
    if (!prev.has(name))
      return new Set([...prev, ...next])
  }
  return prev
}

/** Keep `prev` while `next` holds the same names, so consumers see a stable object. */
function mergeNames(prev: Record<string, string>, next: Record<string, string>): Record<string, string> {
  for (const key of Object.keys(next)) {
    if (prev[key] !== next[key])
      return { ...prev, ...next }
  }
  return prev
}

export function ActivityRoot({
  client,
  scope,
  resource,
  extra,
  lockedFilters,
  filters: filtersProp,
  defaultFilters = DEFAULT_ACTIVITY_FILTERS,
  onFiltersChange,
  timeRange: timeRangeProp,
  defaultTimeRange = DEFAULT_ACTIVITY_TIME_RANGE,
  onTimeRangeChange,
  groupByResource: groupProp,
  defaultGroupByResource = false,
  onGroupByResourceChange,
  selectedName: selectedProp,
  defaultSelectedName = null,
  onSelectedNameChange,
  live: liveProp,
  defaultLive = false,
  onLiveChange,
  pageSize,
  collapse,
  resolveLink,
  linkComponent,
  currentUser: currentUserProp,
  showSystemDetails = false,
  feed: feedProp,
  className,
  children,
}: ActivityRootProps) {
  if (process.env.NODE_ENV !== 'production' && !client && !feedProp && !warnedNoClient) {
    warnedNoClient = true
    console.warn('[Activity.Root] Pass a `client` (or a precomputed `feed`); nothing will load without one.')
  }

  const [filters, setFilters] = useControllableState<ActivityFilters>(filtersProp, defaultFilters, onFiltersChange)
  const [timeRange, setTimeRange] = useControllableState<ActivityTimeRange>(timeRangeProp, defaultTimeRange, onTimeRangeChange)
  const [groupByResource, setGroupByResource] = useControllableState(groupProp, defaultGroupByResource, onGroupByResourceChange)
  const [selectedName, setSelectedName] = useControllableState<string | null>(selectedProp, defaultSelectedName, onSelectedNameChange)
  const [live, setLive] = useControllableState(liveProp, defaultLive, onLiveChange)

  const effectiveFilters = useMemo(() => mergeActivityFilters(filters, lockedFilters), [filters, lockedFilters])

  // --- registrations -----------------------------------------------------------

  const [parts, setParts] = useState({ detail: 0, filters: 0 })
  const registerPart = useCallback((part: ActivityPart) => {
    setParts(current => ({ ...current, [part]: current[part] + 1 }))
    return () => setParts(current => ({ ...current, [part]: current[part] - 1 }))
  }, [])

  // The feed's sentinel check: hold live arrivals while the top is out of view.
  const topVisibleRef = useRef<(() => boolean) | null>(null)
  const registerTopVisible = useCallback((check: () => boolean) => {
    topVisibleRef.current = check
    return () => {
      if (topVisibleRef.current === check)
        topVisibleRef.current = null
    }
  }, [])
  const holdNew = useCallback(() => {
    const check = topVisibleRef.current
    return check ? !check() : false
  }, [])

  // --- feed --------------------------------------------------------------------

  const ownFeed = useActivityFeed({
    client: client ?? NO_CLIENT,
    scope,
    resource,
    filters: effectiveFilters,
    extra,
    timeRange,
    pageSize,
    live,
    holdNew,
    enabled: !feedProp && !!client,
  })
  const feed = feedProp ?? ownFeed
  const liveAvailable = scope.type !== 'user' && isOpenEndedTimeRange(timeRange) && (!!feedProp || !!client?.watch)

  // --- selection ---------------------------------------------------------------

  // The activity a row was opened with: the detail stays on it even when a
  // filter change ("Only this" / "Exclude" from the detail) drops it from the
  // list. Shared links have no object and fall back to the list, then a lookup.
  const [opened, setOpened] = useState<Activity | null>(null)
  const bound = opened && selectedName && opened.metadata?.name === selectedName ? opened : null
  const fromList = useMemo(
    () => (selectedName ? feed.activities.find(a => a.metadata?.name === selectedName) : undefined),
    [feed.activities, selectedName],
  )
  const lookup = useActivityByName({
    client: client ?? NO_CLIENT,
    scope,
    name: selectedName,
    enabled: !!client && parts.detail > 0 && !fromList && !bound && !feed.isLoading,
  })
  const selectedActivity = fromList ?? bound ?? lookup.activity ?? null
  let selectedStatus: ActivitySelectedStatus = 'idle'
  if (selectedName) {
    if (selectedActivity)
      selectedStatus = 'ready'
    else if (lookup.activity === null || lookup.error || (!client && !feed.isLoading))
      selectedStatus = 'not-found'
    else
      selectedStatus = 'loading'
  }

  const selectActivity = useCallback((activity: Activity | null) => {
    setOpened(activity)
    setSelectedName(activity?.metadata?.name ?? null)
  }, [setSelectedName])

  // --- derived -----------------------------------------------------------------

  // Remember display names seen this session, so a chip still reads "Ben Ortiz"
  // after his activities are filtered out ("previous value" pattern).
  const seenNames = useMemo(
    () => actorDisplayNames(selectedActivity ? [...feed.activities, selectedActivity] : feed.activities),
    [feed.activities, selectedActivity],
  )
  const [actorNames, setActorNames] = useState(seenNames)
  const mergedNames = mergeNames(actorNames, seenNames)
  if (mergedNames !== actorNames)
    setActorNames(mergedNames)
  // Likewise the actor names seen as automation, so a chip for one keeps reading "Datum".
  const seenSystem = useMemo(
    () => systemActorNames(selectedActivity ? [...feed.activities, selectedActivity] : feed.activities),
    [feed.activities, selectedActivity],
  )
  const [systemActors, setSystemActors] = useState<ReadonlySet<string>>(seenSystem)
  const mergedSystem = mergeSet(systemActors, seenSystem)
  if (mergedSystem !== systemActors)
    setSystemActors(mergedSystem)

  const updateFilters = useCallback((update: ActivityFiltersChange) => setFilters(update), [setFilters])
  const clearFilters = useCallback(() => setFilters({ changeSource: 'all' }), [setFilters])
  const setSearch = useCallback(
    (search: string) => setFilters(current => ({ ...current, search: search || undefined })),
    [setFilters],
  )
  const applyFilterAction = useCallback(
    (action: 'only' | 'exclude', field: ActivityFacetField, value: string) =>
      setFilters(current => applyActivityFilterAction(current, action, field, value)),
    [setFilters],
  )

  // Compared by content, so an object written inline doesn't re-render every row.
  const { uid: viewerUid, username: viewerUsername, email: viewerEmail } = currentUserProp ?? {}
  const currentUser = useMemo<ActivityCurrentUser | undefined>(
    () => (viewerUid || viewerUsername || viewerEmail ? { uid: viewerUid, username: viewerUsername, email: viewerEmail } : undefined),
    [viewerUid, viewerUsername, viewerEmail],
  )

  const stable = useMemo<ActivityStableContextValue>(() => ({
    resolveLink,
    linkComponent,
    currentUser,
    showSystemDetails,
    applyFilterAction,
    registerPart,
    registerTopVisible,
  }), [resolveLink, linkComponent, currentUser, showSystemDetails, applyFilterAction, registerPart, registerTopVisible])

  const mounted = useMemo(() => ({ detail: parts.detail > 0, filters: parts.filters > 0 }), [parts.detail, parts.filters])

  const value = useMemo<ActivityContextValue>(() => ({
    client,
    scope,
    resource,
    extra,
    lockedFilters,
    feed,
    filters,
    effectiveFilters,
    setFilters: updateFilters,
    clearFilters,
    hasActiveFilters: activityFilterCount(filters) > 0 || (filters.changeSource ?? 'all') !== 'all',
    search: filters.search ?? '',
    setSearch,
    timeRange,
    setTimeRange,
    groupByResource,
    setGroupByResource,
    live,
    setLive,
    liveAvailable,
    selectedName,
    selectActivity,
    selectedActivity,
    selectedStatus,
    collapse,
    resolveLink,
    linkComponent,
    currentUser,
    actorNames: mergedNames,
    systemActorNames: mergedSystem,
    mounted,
  }), [
    client,
    scope,
    resource,
    extra,
    lockedFilters,
    feed,
    filters,
    effectiveFilters,
    updateFilters,
    clearFilters,
    setSearch,
    timeRange,
    setTimeRange,
    groupByResource,
    setGroupByResource,
    live,
    setLive,
    liveAvailable,
    selectedName,
    selectActivity,
    selectedActivity,
    selectedStatus,
    collapse,
    resolveLink,
    linkComponent,
    currentUser,
    mergedNames,
    mergedSystem,
    mounted,
  ])

  return (
    <ActivityStableContext value={stable}>
      <ActivityContext value={value}>
        {/*
          Not a size container: one ignores its content's width, so Root would
          collapse in a shrink-to-fit parent (an inline header, a popover)
          around a lone Activity.Summary. The Toolbar and the Feed are each
          their own `activity` container instead.
        */}
        <div data-slot="activity-root" className={cn('flex h-full min-h-0 w-full flex-col', className)}>
          {children}
        </div>
      </ActivityContext>
    </ActivityStableContext>
  )
}
