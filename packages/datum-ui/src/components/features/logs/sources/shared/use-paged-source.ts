'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLatestRef } from '../../../../../hooks/use-latest-ref'
import { toError, withRetry } from '../../../activity/client/retry'
import { isRejectedCursor } from './http'

/** One page of a query, newest first. */
export interface SourcePage<T> {
  items: T[]
  /** Present while more pages exist. */
  continue?: string
}

export interface UsePagedSourceOptions<T> {
  /**
   * Content identity of the query (scope, filter, range, page size). A
   * change aborts what's in flight and starts again from page one. `null`
   * fetches nothing.
   */
  queryKey: string | null
  /** Fetch one page. Read at request time, so it can be inline. */
  fetchPage: (cursor: string | undefined, signal: AbortSignal) => Promise<SourcePage<T>>
  /** Retries for transient (non-4xx) failures. Default 2. */
  retry?: number
}

export interface PagedSource<T> {
  /** Every loaded page, in order. While a new query loads, the previous query's. */
  items: T[]
  /** Pages loaded for the rows in `items`. */
  pages: number
  /** First load: nothing to show yet. */
  isLoading: boolean
  /** A first-page request is in flight (new query or refresh). */
  isFetching: boolean
  /** `items` belong to an earlier query while the current one loads. */
  isStale: boolean
  /** The current query's first page failed. A failed refresh keeps its rows. */
  error: Error | null
  hasMore: boolean
  /** Next page. After a failure the first call retries it; a second failure, or a rejected cursor, starts over. */
  loadMore: () => void
  isFetchingMore: boolean
  loadMoreError: Error | null
  /** Refetch from page one, keeping the rows until it lands. */
  refresh: () => void
  /** Bumps each time a first page lands. */
  generation: number
}

interface State<T> {
  /** `token:key` of the last first-page request that finished. */
  settled: string | null
  key: string | null
  pages: SourcePage<T>[]
  loaded: boolean
  error: Error | null
  moreLoading: boolean
  moreError: Error | null
  moreFailures: number
  generation: number
}

function initial<T>(generation = 0): State<T> {
  return {
    settled: null,
    key: null,
    pages: [],
    loaded: false,
    error: null,
    moreLoading: false,
    moreError: null,
    moreFailures: 0,
    generation,
  }
}

/**
 * Continue-token paging for an ephemeral query resource (EventQuery,
 * AuditLogQuery): page one per query key, `loadMore` for the rest, earlier
 * rows kept on screen while a new query or a refresh loads, transient
 * failures retried with backoff, and a rejected cursor restarting from page
 * one. The same state machine as `useActivityFeed`, without the live half.
 */
export function usePagedSource<T>({ queryKey, fetchPage, retry = 2 }: UsePagedSourceOptions<T>): PagedSource<T> {
  const fetchRef = useLatestRef(fetchPage)
  const [token, setToken] = useState(0)
  const [state, setState] = useState<State<T>>(initial)
  const stateRef = useLatestRef(state)
  const moreAbortRef = useRef<AbortController | null>(null)
  const requestId = queryKey === null ? null : `${token}:${queryKey}`

  useEffect(() => {
    if (queryKey === null || requestId === null)
      return
    const controller = new AbortController()
    const { signal } = controller
    withRetry(() => fetchRef.current(undefined, signal), signal, retry).then(
      (page) => {
        if (!signal.aborted)
          setState(s => ({ ...initial<T>(s.generation + 1), settled: requestId, key: queryKey, pages: [page], loaded: true }))
      },
      (error) => {
        if (signal.aborted)
          return
        setState(s => s.key === queryKey
          ? { ...s, settled: requestId, error: toError(error), moreLoading: false }
          : { ...initial<T>(s.generation), settled: requestId, key: queryKey, error: toError(error) })
      },
    )
    return () => {
      controller.abort()
      if (moreAbortRef.current) {
        moreAbortRef.current.abort()
        moreAbortRef.current = null
        setState(s => (s.moreLoading ? { ...s, moreLoading: false } : s))
      }
    }
  }, [queryKey, requestId, retry, fetchRef])

  const refresh = useCallback(() => setToken(t => t + 1), [])

  const loadMore = useCallback(() => {
    const s = stateRef.current
    const cursor = s.pages.at(-1)?.continue
    if (s.key !== queryKey || !s.loaded || !cursor || moreAbortRef.current)
      return
    if (s.moreError && (isRejectedCursor(s.moreError) || s.moreFailures >= 2)) {
      refresh()
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    moreAbortRef.current = controller
    setState(prev => ({ ...prev, moreLoading: true, moreError: null }))
    withRetry(() => fetchRef.current(cursor, signal), signal, retry).then(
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
  }, [queryKey, refresh, retry, stateRef, fetchRef])

  const current = queryKey !== null && state.key === queryKey
  const isFetching = requestId !== null && state.settled !== requestId
  const items = useMemo(() => state.pages.flatMap(page => page.items), [state.pages])

  return {
    items,
    pages: state.pages.length,
    isLoading: isFetching && !state.loaded,
    isFetching,
    isStale: isFetching && state.loaded && !current,
    error: current ? state.error : null,
    hasMore: current && state.loaded && !!state.pages.at(-1)?.continue,
    loadMore,
    isFetchingMore: current && state.moreLoading,
    loadMoreError: current ? state.moreError : null,
    refresh,
    generation: state.generation,
  }
}
