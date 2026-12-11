'use client'

import type {
  Activity,
  ActivityClient,
  ActivityFilters,
  ActivityListRequest,
  ActivityListResult,
  ActivityLiveStatus,
  ActivityResourceFilter,
  ActivityScope,
  ActivityTimeRange,
} from '../types'
import type { ActivityLiveContext, ActivityLiveQuery } from './use-activity-live'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLatestRef } from '../../../../hooks/use-latest-ref'
import { isExpiredContinue } from '../client/errors'
import { toError, withRetry } from '../client/retry'
import { activityWatchFieldSelector, buildActivityCel } from '../utils/filters'
import { activityIdentity, activityTime, flattenActivityPages, mergeStreamed, presentHeld } from '../utils/live'
import { createActivityLiveStore } from '../utils/live-store'
import { activityScopeKey } from '../utils/scope'
import { DEFAULT_ACTIVITY_TIME_RANGE, inTimeRange, isOpenEndedTimeRange, isRelativeTimeBound } from '../utils/time-range'
import { useActivityClock } from './use-activity-clock'
import { useActivityLive } from './use-activity-live'

export interface UseActivityFeedOptions {
  /** Transport. Create it once; a new identity alone doesn't refetch. */
  client: ActivityClient
  /** Whose activity: a project, an organization, a user, or the platform. */
  scope: ActivityScope
  /** Limit the feed to one resource (or a family by name prefix). */
  resource?: ActivityResourceFilter
  /** Effective filters (user selections merged with any locked ones). */
  filters?: ActivityFilters
  /** Full-text search. Overrides `filters.search` when set. */
  search?: string
  /** Extra raw CEL, ANDed with everything else. */
  extra?: string
  /** Default the last 7 days (`{ start: 'now-7d' }`). */
  timeRange?: ActivityTimeRange
  /** Items per request. Default 30. */
  pageSize?: number
  /** Follow continue tokens with `loadMore`. False for fixed-size views. Default true. */
  paginate?: boolean
  /**
   * Stream new activity in. Needs `client.watch` and an open-ended time
   * range, and is always off for user scope (activities are published under
   * their project/org, so a user-scoped watch never matches). Default false.
   */
  live?: boolean
  /**
   * Hold live arrivals back instead of inserting them, so the list doesn't
   * move under a reader who has scrolled down. Held items are counted in
   * `pendingCount` and shown by `showPending()`. Pass a boolean (held items
   * appear when it turns false), or a function checked at arrival time (e.g.
   * "is the top of the list out of view?"), then call `showPending()` when the
   * reader is back at the top. Default false.
   */
  holdNew?: boolean | (() => boolean)
  /** Default true. */
  enabled?: boolean
  /** Retries for transient (non-4xx) failures. Default 2. */
  retry?: number
}

export interface ActivityFeed {
  /**
   * What to show: fetched pages plus streamed items, newest first, de-duplicated,
   * inside the time range, minus deleted and held items. While a new query
   * loads, the previous query's results stay here.
   */
  activities: Activity[]
  /** Live arrivals held back (`holdNew`), still in the list. */
  pendingCount: number
  /** Show held arrivals. Returns the id of the newest one (first in the list), for focus. */
  showPending: () => string | undefined
  /** Ids that just appeared (arrived live or revealed), with a stagger index; cleared after ~1.5s. */
  freshIds: ReadonlyMap<string, number>
  /** Increments on each batch of live arrivals (e.g. to pulse a live dot). */
  arrivals: number
  /** Polite live-region text ("3 new activities"), throttled to one per 10s. */
  announcement: string
  /** First load: nothing to show yet. */
  isLoading: boolean
  /**
   * A first-page request is in flight (initial load, input change or
   * `refresh`). Earlier results stay in `activities` meanwhile. Gap-fills
   * and `loadMore` don't set it.
   */
  isFetching: boolean
  /**
   * The rows in `activities` belong to an earlier query (other filters,
   * search or range) while the current one loads: show them as out of date.
   * A refresh of the same query doesn't set it.
   */
  isStale: boolean
  /** The current query's first page failed. Rows from a successful earlier load stay on screen. */
  error: Error | null
  hasMore: boolean
  /**
   * Fetch the next page. After a failure, the first call retries the page; a
   * second failure, or an expired continue token, starts over from page one.
   */
  loadMore: () => void
  isFetchingMore: boolean
  loadMoreError: Error | null
  /** Refetch from the first page, keeping the current rows until it lands. */
  refresh: () => void
  liveStatus: ActivityLiveStatus
  liveError: Error | null
  /** Serialised identity of the query; changes when any input that affects results does. */
  queryKey: string
  /** The CEL filter sent to the server, if any. */
  cel: string | undefined
}

interface PagesState {
  /** Id (`token:key`) of the last first-page request that finished. */
  settled: string | null
  /** Query the pages belong to. */
  key: string | null
  pages: ActivityListResult[]
  /** `pages` came from a successful response for `key`. */
  loaded: boolean
  error: Error | null
  moreLoading: boolean
  moreError: Error | null
  /** Consecutive `loadMore` failures. */
  moreFailures: number
}

const INITIAL: PagesState = {
  settled: null,
  key: null,
  pages: [],
  loaded: false,
  error: null,
  moreLoading: false,
  moreError: null,
  moreFailures: 0,
}

/** How long `freshIds` keeps an id. */
const FRESH_MS = 1_500

/**
 * Fetch, page and live-stream an activity feed.
 *
 * ```tsx
 * const client = useMemo(() => createActivityHttpClient({ baseUrl: '/api/proxy' }), [])
 * const feed = useActivityFeed({ client, scope, filters, timeRange, live: true })
 * ```
 *
 * Inputs are keyed by content, so inline objects don't refetch. Changing any
 * of them aborts the in-flight request and resets the live stream.
 */
export function useActivityFeed(options: UseActivityFeedOptions): ActivityFeed {
  const { client, scope, resource, filters, extra, pageSize = 30, paginate = true, live = false, enabled = true, retry = 2 } = options
  const search = (options.search ?? filters?.search)?.trim() || undefined
  const start = (options.timeRange ?? DEFAULT_ACTIVITY_TIME_RANGE).start
  const end = (options.timeRange ?? DEFAULT_ACTIVITY_TIME_RANGE).end
  const timeRange = useMemo<ActivityTimeRange>(() => (end ? { start, end } : { start }), [start, end])
  const cel = buildActivityCel({ resource, filters, extra })
  const fieldSelector = activityWatchFieldSelector({ filters })
  const queryKey = JSON.stringify([activityScopeKey(scope), cel ?? '', search ?? '', start, end || 'now', pageSize, paginate])

  const request: ActivityListRequest = {
    scope,
    filter: cel,
    search,
    startTime: start,
    endTime: end || 'now',
    limit: pageSize,
  }
  const latestRef = useLatestRef({ client, request, retry })

  // --- pages ------------------------------------------------------------------

  const [reloadToken, setReloadToken] = useState(0)
  const [state, setState] = useState<PagesState>(INITIAL)
  const stateRef = useLatestRef(state)
  const moreAbortRef = useRef<AbortController | null>(null)
  const requestId = `${reloadToken}:${queryKey}`

  useEffect(() => {
    if (!enabled)
      return
    const controller = new AbortController()
    const { signal } = controller
    const { client, request, retry } = latestRef.current
    withRetry(() => client.list(request, { signal }), signal, retry).then(
      (page) => {
        if (!signal.aborted)
          setState({ ...INITIAL, settled: requestId, key: queryKey, pages: [page], loaded: true })
      },
      (error) => {
        if (signal.aborted)
          return
        // A failed refresh keeps its rows; a new query that fails has none.
        // Either way page 1 restarted, so no "load more" is still running.
        setState(s => s.key === queryKey
          ? { ...s, settled: requestId, error: toError(error), moreLoading: false }
          : { ...INITIAL, settled: requestId, key: queryKey, error: toError(error) })
      },
    )
    return () => {
      controller.abort()
      // Page 1 is restarting: abort any "load more" and clear its spinner (an
      // aborted request never settles, so nothing else would).
      if (moreAbortRef.current) {
        moreAbortRef.current.abort()
        moreAbortRef.current = null
        setState(s => (s.moreLoading ? { ...s, moreLoading: false } : s))
      }
    }
  }, [enabled, requestId, queryKey, latestRef])

  const refresh = useCallback(() => setReloadToken(t => t + 1), [])

  const loadMore = useCallback(() => {
    const s = stateRef.current
    const cursor = s.pages.at(-1)?.continue
    if (!paginate || s.key !== queryKey || !s.loaded || !cursor || moreAbortRef.current)
      return
    if (s.moreError && (isExpiredContinue(s.moreError) || s.moreFailures >= 2)) {
      refresh()
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    moreAbortRef.current = controller
    setState(prev => ({ ...prev, moreLoading: true, moreError: null }))
    const { client, request, retry } = latestRef.current
    withRetry(() => client.list({ ...request, continue: cursor }, { signal }), signal, retry).then(
      (page) => {
        if (!signal.aborted)
          setState(prev => prev.key !== queryKey ? prev : { ...prev, pages: [...prev.pages, page], moreLoading: false, moreFailures: 0 })
      },
      (error) => {
        if (!signal.aborted) {
          setState(prev => prev.key !== queryKey
            ? prev
            : { ...prev, moreLoading: false, moreError: toError(error), moreFailures: prev.moreFailures + 1 })
        }
      },
    ).finally(() => {
      if (moreAbortRef.current === controller)
        moreAbortRef.current = null
    })
  }, [paginate, queryKey, refresh, stateRef, latestRef])

  const current = state.key === queryKey
  const isFetching = enabled && state.settled !== requestId
  const fetched = useMemo(() => flattenActivityPages(state.pages), [state.pages])

  // --- live -------------------------------------------------------------------

  const [store] = useState(createActivityLiveStore)
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => () => store.dispose(), [store])

  const fetchedIds = useMemo(() => new Set(fetched.map(activityIdentity)), [fetched])
  const newestFetched = useMemo(() => fetched.reduce((max, a) => Math.max(max, activityTime(a)), -Infinity), [fetched])
  const oldestFetched = useMemo(() => fetched.reduce((min, a) => Math.min(min, activityTime(a)), Infinity), [fetched])
  const complete = state.loaded && !state.pages.at(-1)?.continue
  const liveContextRef = useLatestRef<ActivityLiveContext>({
    fetchedIds,
    newestFetched,
    oldestFetched: oldestFetched === Infinity ? -Infinity : oldestFetched,
    complete,
    hold: options.holdNew,
  })
  const liveQueryRef = useLatestRef<ActivityLiveQuery>({
    client,
    request,
    fieldSelector,
    match: { resource, filters: { ...filters, search }, extra, timeRange },
  })

  // Gate on "has data for this query", not "last request succeeded": a
  // failed refresh keeps its rows, and should keep the stream.
  const liveEnabled = live && enabled && !!client.watch && scope.type !== 'user'
    && isOpenEndedTimeRange(timeRange) && current && state.loaded
  useActivityLive({ store, enabled: liveEnabled, queryKey, queryRef: liveQueryRef, contextRef: liveContextRef })

  // Re-anchor: past MAX_STREAMED the stream buffer can't grow forever, and
  // evicting its oldest items would leave a hole between them and the fetched
  // pages ("Load more" would continue below it). Refetch page 1 instead, so
  // the newest rows come from a normal page with a continue token, and keep
  // only the streamed items that page doesn't cover.
  const reloadTokenRef = useLatestRef(reloadToken)
  const reanchorRef = useRef<{ token: number, key: string } | null>(null)
  useEffect(() => {
    if (!snapshot.overflowed || reanchorRef.current?.key === queryKey)
      return
    const token = reloadTokenRef.current + 1
    reanchorRef.current = { token, key: queryKey }
    setReloadToken(token)
  }, [snapshot.overflowed, queryKey, reloadTokenRef])
  useEffect(() => {
    const pending = reanchorRef.current
    if (!pending || pending.key !== state.key || !state.settled)
      return
    // `settled` is `token:key`; a later refresh of the same query counts too.
    const [token] = state.settled.split(':', 1)
    if (!state.settled.endsWith(`:${pending.key}`) || Number(token) < pending.token)
      return
    reanchorRef.current = null
    if (state.error)
      store.clearOverflow()
    else
      store.rebase({ isFetched: id => fetchedIds.has(id), oldestFetched: oldestFetched === Infinity ? -Infinity : oldestFetched, complete })
  }, [state.settled, state.key, state.error, store, fetchedIds, oldestFetched, complete])

  const holdFlag = typeof options.holdNew === 'function' ? undefined : Boolean(options.holdNew)
  useEffect(() => {
    if (holdFlag === false)
      store.reveal()
  }, [holdFlag, store])

  useEffect(() => {
    if (snapshot.fresh.size === 0)
      return
    const timer = setTimeout(store.clearFresh, FRESH_MS)
    return () => clearTimeout(timer)
  }, [snapshot.fresh, store])

  // The query is bounded by the range server-side; this keeps the list honest
  // for anything that arrives another way (streamed, gap-filled, or a previous
  // range's rows kept on screen while the new one loads). A relative start
  // (`now-1h`) slides on the shared 30s clock, so rows age out of the range.
  const clock = useActivityClock()
  const now = isRelativeTimeBound(start) ? clock : 0
  const merged = useMemo(
    () => mergeStreamed(fetched, snapshot.streamed, snapshot.deleted)
      .filter(a => inTimeRange(a.metadata?.creationTimestamp, timeRange, now || Date.now())),
    [fetched, snapshot.streamed, snapshot.deleted, timeRange, now],
  )
  const { held } = snapshot
  const activities = useMemo(
    () => held.size ? merged.filter(a => !held.has(activityIdentity(a) ?? '')) : merged,
    [merged, held],
  )
  const pendingCount = useMemo(
    () => held.size ? presentHeld(held, new Set(merged.map(a => activityIdentity(a) ?? ''))) : 0,
    [merged, held],
  )
  const showPending = useCallback(() => store.reveal(), [store])

  const error = current ? state.error : null
  const hasMore = paginate && current && state.loaded && !!state.pages.at(-1)?.continue
  const isFetchingMore = current && state.moreLoading
  const loadMoreError = current ? state.moreError : null
  const isLoading = isFetching && !state.loaded
  const isStale = isFetching && state.loaded && !current
  // One object per actual change, so a context built on it stays memoised.
  return useMemo(() => ({
    activities,
    pendingCount,
    showPending,
    freshIds: snapshot.fresh,
    arrivals: snapshot.arrivals,
    announcement: snapshot.announcement,
    isLoading,
    isFetching,
    isStale,
    error,
    hasMore,
    loadMore,
    isFetchingMore,
    loadMoreError,
    refresh,
    liveStatus: snapshot.status,
    liveError: snapshot.error,
    queryKey,
    cel,
  }), [
    activities,
    pendingCount,
    showPending,
    snapshot.fresh,
    snapshot.arrivals,
    snapshot.announcement,
    isLoading,
    isFetching,
    isStale,
    error,
    hasMore,
    loadMore,
    isFetchingMore,
    loadMoreError,
    refresh,
    snapshot.status,
    snapshot.error,
    queryKey,
    cel,
  ])
}
