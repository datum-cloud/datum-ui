'use client'

/**
 * Live updates for a feed. Internal to `useActivityFeed`.
 *
 * - A 2xx response counts as connected (the server sends nothing until an
 *   activity arrives); the retry budget resets once a stream has stayed open
 *   for a couple of seconds. Proxies close idle streams (the portal's after
 *   ~12s); a clean close reconnects after a short pause and doesn't count as a
 *   failure. Only real errors count toward the retry cap; 401/403 stop
 *   retrying (`unavailable`).
 * - A watch without resourceVersion starts at "now" (JetStream DeliverNew; no
 *   initial list, no replay). Each streamed activity's resourceVersion is its
 *   stream sequence, and a reconnect passes the last one back so the server
 *   resumes from it. On top of that, the first open, any reconnect after an
 *   error, and a return to a hidden tab fetch the first page of the same
 *   query and merge it, which covers the query→watch gap and anything the
 *   resume can't. A proxy's clean idle close just resumes.
 * - While the tab is hidden the stream is closed; it reopens on return. After
 *   giving up (`error`), coming back online or to the tab tries again.
 * - The stream is in publish order, so late (re)published items arrive with
 *   old timestamps: `matchActivity` re-checks the time range and drops them.
 * - The server ignores CEL for watches (milo-os/activity#262) and only
 *   `spec.changeSource` works as a field selector, so every streamed item is
 *   re-checked with `matchActivity`; items only the server can judge (raw CEL
 *   or search) trigger a throttled first-page fetch instead.
 */
import type { RefObject } from 'react'
import type { Activity, ActivityClient, ActivityListRequest, ActivityTimeRange } from '../types'
import type { ActivityQueryInput } from '../utils/filters'
import type { ActivityLiveStore } from '../utils/live-store'
import { useEffect } from 'react'
import { activityErrorStatus, isActivityForbidden } from '../client/errors'
import { matchActivity } from '../utils/filters'
import { activityIdentity, runGapFill } from '../utils/live'

const BASE_DELAY_MS = 1_000
const MAX_DELAY_MS = 30_000
const MAX_ERROR_ATTEMPTS = 8
/** Pause before reopening a stream the proxy closed cleanly. */
const CLEAN_RECONNECT_MS = 500
/** A clean close sooner than this after opening counts as a failure (no tight loops). */
const MIN_HEALTHY_STREAM_MS = 2_000
export const GAP_FILL_THROTTLE_MS = 1_500

/** The query a stream serves, captured when it starts. */
export interface ActivityLiveQuery {
  client: ActivityClient
  request: ActivityListRequest
  match: ActivityQueryInput & { timeRange: ActivityTimeRange }
  fieldSelector?: string
}

/** Read at arrival time: what's already fetched, and whether to hold. */
export interface ActivityLiveContext {
  fetchedIds: ReadonlySet<string | undefined>
  newestFetched: number
  /** Oldest loaded row's time; late items older than this wait for paging. */
  oldestFetched: number
  /** No more pages, so any late item belongs in the list. */
  complete: boolean
  hold: boolean | (() => boolean) | undefined
}

export function useActivityLive(options: {
  store: ActivityLiveStore
  enabled: boolean
  /** The stream restarts (and its buffers reset) when this changes. */
  queryKey: string
  queryRef: RefObject<ActivityLiveQuery>
  contextRef: RefObject<ActivityLiveContext>
}) {
  const { store, enabled, queryKey, queryRef, contextRef } = options

  useEffect(() => {
    store.reset(enabled ? 'connecting' : 'off')
    const { client, request, match, fieldSelector } = queryRef.current
    if (!enabled || !client.watch)
      return
    const controller = new AbortController()
    const { signal } = controller
    let errorAttempts = 0
    let resourceVersion: string | undefined
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let gapTimer: ReturnType<typeof setTimeout> | undefined
    /** The open (or opening) stream; aborted to pause it while the tab is hidden. */
    let connection: AbortController | undefined
    /** The tab is hidden: no stream until it is visible again. */
    let paused = false
    /**
     * Fetch page 1 once the next stream opens: on the first open, after an
     * error (or a resume point the server rejected), and after a pause. Not
     * after a proxy's clean idle close, which resumes from the last
     * resourceVersion: a gap-fill there would run a query every few seconds
     * for as long as the tab is open.
     */
    let gapFillOnOpen = true

    const add = (items: Activity[]) => {
      const { fetchedIds, newestFetched, oldestFetched, complete, hold } = contextRef.current
      store.add(items, {
        isFetched: id => fetchedIds.has(id),
        newestFetched,
        oldestFetched,
        complete,
        hold: typeof hold === 'function' ? hold() : Boolean(hold),
      })
    }

    const fetchLatest = async (s: AbortSignal) => (await client.list(request, { signal: s })).items
    const gapFill = () => void runGapFill(fetchLatest, signal, add)
    // Throttled, not debounced: a pending fetch is never pushed back, so a
    // steady stream of items only the server can judge still gets one
    // fetch per interval instead of none.
    const scheduleGapFill = () => {
      if (gapTimer !== undefined)
        return
      gapTimer = setTimeout(() => {
        gapTimer = undefined
        gapFill()
      }, GAP_FILL_THROTTLE_MS)
    }

    const apply = (type: string, activity: Activity) => {
      if (type === 'DELETED') {
        const id = activityIdentity(activity)
        if (id)
          store.remove(id)
        return
      }
      const verdict = matchActivity(activity, match)
      if (verdict === 'no-match')
        return
      if (verdict === 'unknown')
        scheduleGapFill()
      else
        add([activity])
    }

    /** Open a new stream, replacing any current one. */
    function start() {
      clearTimeout(retryTimer)
      retryTimer = undefined
      connection?.abort()
      connection = new AbortController()
      void connect(connection.signal)
    }

    function backoff() {
      errorAttempts += 1
      gapFillOnOpen = true
      if (errorAttempts > MAX_ERROR_ATTEMPTS) {
        store.setStatus('error')
        return
      }
      store.setStatus('reconnecting')
      const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (errorAttempts - 1))
      retryTimer = setTimeout(start, delay)
    }

    async function connect(stream: AbortSignal) {
      let openedAt = 0
      // A client that never calls onOpen is "open" at its first event.
      const opened = () => {
        if (openedAt || stream.aborted)
          return
        openedAt = Date.now()
        store.setStatus('live', null)
        if (gapFillOnOpen) {
          gapFillOnOpen = false
          gapFill()
        }
      }
      try {
        const events = client.watch!({ scope: request.scope, fieldSelector, resourceVersion, onOpen: opened }, { signal: stream })
        for await (const event of events) {
          if (stream.aborted)
            return
          opened()
          if (event.type === 'ERROR') {
            const status = event.object as unknown as { message?: string, code?: number }
            const err = new Error(status?.message ?? 'Watch error') as Error & { status?: number }
            err.status = status?.code
            throw err
          }
          const rv = event.object?.metadata?.resourceVersion
          if (rv)
            resourceVersion = rv
          if (event.type === 'BOOKMARK')
            continue
          apply(event.type, event.object)
        }
        if (stream.aborted)
          return
        // Clean close (e.g. a proxy's idle timeout): reconnect without counting
        // it, and stay "live", unless the stream died immediately.
        if (openedAt && Date.now() - openedAt >= MIN_HEALTHY_STREAM_MS) {
          errorAttempts = 0
          retryTimer = setTimeout(start, CLEAN_RECONNECT_MS)
        }
        else {
          backoff()
        }
      }
      catch (err) {
        if (stream.aborted)
          return
        const error = err instanceof Error ? err : new Error(String(err))
        store.setStatus(store.getSnapshot().status, error)
        if (isActivityForbidden(error)) {
          store.setStatus('unavailable', error)
          return
        }
        // The server rejected where we asked to resume from (410 Gone: too old,
        // or another 4xx about the resourceVersion). Resending it would fail
        // forever: drop it and start from "now"; the gap-fill on reconnect
        // covers what the resume would have.
        const status = activityErrorStatus(error)
        if (resourceVersion && status !== undefined && status >= 400 && status < 500)
          resourceVersion = undefined
        // A stream that stayed up a while proves the connection: start the
        // retry budget afresh. (Not reset on open alone, so open-then-fail
        // loops still hit the cap.)
        if (openedAt && Date.now() - openedAt >= MIN_HEALTHY_STREAM_MS)
          errorAttempts = 0
        backoff()
      }
    }

    const hidden = () => typeof document !== 'undefined' && document.hidden

    /** After giving up (`error`), try again from scratch. */
    const retryAfterError = () => {
      if (paused || store.getSnapshot().status !== 'error')
        return
      errorAttempts = 0
      gapFillOnOpen = true
      store.setStatus('reconnecting')
      start()
    }

    // A hidden tab holds no stream: it is closed on hide and reopened (with a
    // gap-fill for what was missed) when the tab is visible again.
    const onVisibility = () => {
      if (hidden()) {
        if (paused || store.getSnapshot().status === 'unavailable')
          return
        paused = true
        clearTimeout(retryTimer)
        retryTimer = undefined
        connection?.abort()
        connection = undefined
        return
      }
      if (!paused) {
        retryAfterError()
        return
      }
      paused = false
      gapFillOnOpen = true
      if (store.getSnapshot().status === 'error') {
        errorAttempts = 0
        store.setStatus('reconnecting')
      }
      start()
    }

    const hasDocument = typeof document !== 'undefined'
    const hasWindow = typeof window !== 'undefined'
    if (hasDocument)
      document.addEventListener('visibilitychange', onVisibility)
    if (hasWindow)
      window.addEventListener('online', retryAfterError)

    if (hidden())
      paused = true
    else
      start()
    return () => {
      controller.abort()
      connection?.abort()
      clearTimeout(retryTimer)
      clearTimeout(gapTimer)
      if (hasDocument)
        document.removeEventListener('visibilitychange', onVisibility)
      if (hasWindow)
        window.removeEventListener('online', retryAfterError)
    }
  }, [store, enabled, queryKey, queryRef, contextRef])
}
