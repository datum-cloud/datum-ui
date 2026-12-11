import type { UseActivityFeedOptions } from '../hooks/use-activity-feed'
import type {
  Activity,
  ActivityClient,
  ActivityListRequest,
  ActivityListResult,
  ActivityWatchEvent,
  ActivityWatchRequest,
} from '../types'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActivityApiError } from '../client/errors'
import { useActivityFeed } from '../hooks/use-activity-feed'
import { MAX_STREAMED } from '../utils/live-store'
import { makeActivity, names } from './helpers'

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
function item(name: string, minutes: number, extra: Partial<Parameters<typeof makeActivity>[0]> = {}) {
  return makeActivity({ name, timestamp: minutesAgo(minutes), ...extra })
}

interface PendingList {
  request: ActivityListRequest
  signal: AbortSignal
  resolve: (result: ActivityListResult) => void
  reject: (error: unknown) => void
}

/** A watch stream the test pushes events into. */
function channel(request: ActivityWatchRequest, signal: AbortSignal) {
  const queue: ActivityWatchEvent[] = []
  let wake: (() => void) | undefined
  let closed = false
  let failure: unknown
  const notify = () => {
    const w = wake
    wake = undefined
    w?.()
  }
  signal.addEventListener('abort', notify)
  async function* iterate(): AsyncGenerator<ActivityWatchEvent> {
    request.onOpen?.()
    while (!signal.aborted) {
      if (failure)
        throw failure
      const event = queue.shift()
      if (event) {
        yield event
        continue
      }
      if (closed)
        return
      await new Promise<void>((resolve) => {
        wake = resolve
      })
    }
  }
  return {
    request,
    signal,
    stream: iterate(),
    push(event: ActivityWatchEvent) {
      queue.push(event)
      notify()
    },
    fail(error: unknown) {
      failure = error
      notify()
    },
    close() {
      closed = true
      notify()
    },
  }
}

function testClient(options: { watch?: boolean } = {}) {
  const lists: PendingList[] = []
  const watches: ReturnType<typeof channel>[] = []
  const client: ActivityClient = {
    list: vi.fn((request: ActivityListRequest, { signal }: { signal: AbortSignal }) =>
      new Promise<ActivityListResult>((resolve, reject) => {
        lists.push({ request, signal, resolve, reject })
      })),
    ...(options.watch === false
      ? {}
      : {
          watch: (request: ActivityWatchRequest, { signal }: { signal: AbortSignal }) => {
            const ch = channel(request, signal)
            watches.push(ch)
            return ch.stream
          },
        }),
  }
  return { client, lists, watches }
}

const scope = { type: 'project', projectId: 'p1' } as const

function renderFeed(client: ActivityClient, initial: Partial<UseActivityFeedOptions> = {}) {
  return renderHook((props: Partial<UseActivityFeedOptions>) => useActivityFeed({ client, scope, retry: 0, ...props }), {
    initialProps: initial,
  })
}

async function resolveList(pending: PendingList | undefined, items: Activity[], next?: string) {
  await act(async () => {
    pending!.resolve({ items, continue: next })
  })
}

describe('useActivityFeed: fetching', () => {
  it('loads the first page for the scope, filters and range', async () => {
    const { client, lists } = testClient()
    const { result } = renderFeed(client, { filters: { kinds: ['Deployment'], search: ' tls ' }, timeRange: { start: 'now-24h' }, pageSize: 10 })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.isFetching).toBe(true)
    expect(lists[0]!.request).toEqual({
      scope,
      filter: 'spec.resource.kind == \'Deployment\'',
      search: 'tls',
      startTime: 'now-24h',
      endTime: 'now',
      limit: 10,
    })
    await resolveList(lists[0], [item('b', 2), item('a', 5)])
    expect(names(result.current.activities)).toEqual(['b', 'a'])
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isFetching).toBe(false)
    expect(result.current.cel).toBe('spec.resource.kind == \'Deployment\'')
  })

  it('does not refetch when inline inputs are re-created with the same content', async () => {
    const { client, lists } = testClient()
    const { rerender } = renderFeed(client, { filters: { kinds: ['A'] }, timeRange: { start: 'now-7d' } })
    await resolveList(lists[0], [])
    for (let i = 0; i < 3; i++)
      rerender({ filters: { kinds: ['A'] }, timeRange: { start: 'now-7d' } })
    expect(client.list).toHaveBeenCalledTimes(1)
  })

  it('aborts the old request on input change and keeps the previous rows meanwhile', async () => {
    const { client, lists } = testClient()
    const { result, rerender } = renderFeed(client, { filters: { kinds: ['A'] } })
    await resolveList(lists[0], [item('a', 1)])

    rerender({ filters: { kinds: ['B'] } })
    expect(result.current.isFetching).toBe(true)
    expect(result.current.isLoading).toBe(false)
    expect(names(result.current.activities)).toEqual(['a'])

    rerender({ filters: { kinds: ['C'] } })
    expect(lists[1]!.signal.aborted).toBe(true)
    // A response for the superseded query is dropped.
    await resolveList(lists[1], [item('stale', 1)])
    expect(names(result.current.activities)).toEqual(['a'])

    await resolveList(lists[2], [item('c', 1)])
    expect(names(result.current.activities)).toEqual(['c'])
    expect(result.current.isFetching).toBe(false)
  })

  it('aborts in-flight requests on unmount', () => {
    const { client, lists } = testClient()
    const { unmount } = renderFeed(client)
    unmount()
    expect(lists[0]!.signal.aborted).toBe(true)
  })

  it('keeps rows when a refresh fails, and clears them when a new query fails', async () => {
    const { client, lists } = testClient()
    const { result, rerender } = renderFeed(client)
    await resolveList(lists[0], [item('a', 1)])

    act(() => result.current.refresh())
    expect(result.current.isFetching).toBe(true)
    await act(async () => lists[1]!.reject(new ActivityApiError(503, 'down')))
    expect(result.current.error?.message).toBe('down')
    expect(names(result.current.activities)).toEqual(['a'])

    rerender({ filters: { kinds: ['X'] } })
    expect(result.current.error).toBeNull()
    await act(async () => lists[2]!.reject(new ActivityApiError(403, 'forbidden')))
    expect(result.current.error?.message).toBe('forbidden')
    expect(result.current.activities).toEqual([])
    expect(result.current.isLoading).toBe(false)
  })

  it('retries transient failures but not 4xx', async () => {
    vi.useFakeTimers()
    try {
      const { client, lists } = testClient()
      const { result } = renderHook(() => useActivityFeed({ client, scope, retry: 1 }))
      await act(async () => lists[0]!.reject(new ActivityApiError(503, 'flaky')))
      expect(lists).toHaveLength(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000)
      })
      expect(lists).toHaveLength(2)
      await act(async () => lists[1]!.reject(new ActivityApiError(400, 'bad filter')))
      expect(result.current.error?.message).toBe('bad filter')
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('does nothing while disabled', () => {
    const { client } = testClient()
    const { result } = renderFeed(client, { enabled: false })
    expect(client.list).not.toHaveBeenCalled()
    expect(result.current.isFetching).toBe(false)
    expect(result.current.isLoading).toBe(false)
  })
})

describe('useActivityFeed: paging', () => {
  it('appends pages, de-duplicating across them', async () => {
    const { client, lists } = testClient()
    const { result } = renderFeed(client, { pageSize: 2 })
    await resolveList(lists[0], [item('c', 3), item('b', 4)], 'tok1')
    expect(result.current.hasMore).toBe(true)

    act(() => result.current.loadMore())
    act(() => result.current.loadMore()) // ignored while one is in flight
    expect(result.current.isFetchingMore).toBe(true)
    expect(lists).toHaveLength(2)
    expect(lists[1]!.request.continue).toBe('tok1')
    await resolveList(lists[1], [item('b', 4), item('a', 5)])
    expect(names(result.current.activities)).toEqual(['c', 'b', 'a'])
    expect(result.current.hasMore).toBe(false)
    expect(result.current.isFetchingMore).toBe(false)
  })

  it('retries a failed page once, then starts over', async () => {
    const { client, lists } = testClient()
    const { result } = renderFeed(client)
    await resolveList(lists[0], [item('a', 1)], 'tok')

    act(() => result.current.loadMore())
    await act(async () => lists[1]!.reject(new ActivityApiError(500, 'boom')))
    expect(result.current.loadMoreError?.message).toBe('boom')
    act(() => result.current.loadMore())
    expect(lists[2]!.request.continue).toBe('tok')
    await act(async () => lists[2]!.reject(new ActivityApiError(500, 'boom again')))
    act(() => result.current.loadMore())
    expect(lists[3]!.request.continue).toBeUndefined()
    expect(result.current.isFetching).toBe(true)
  })

  it('starts over at once when the continue token expired', async () => {
    const { client, lists } = testClient()
    const { result } = renderFeed(client)
    await resolveList(lists[0], [item('a', 1)], 'tok')
    act(() => result.current.loadMore())
    await act(async () => lists[1]!.reject(new ActivityApiError(410, 'continue token expired')))
    act(() => result.current.loadMore())
    expect(lists[2]!.request.continue).toBeUndefined()
  })

  it('does not page when pagination is off', async () => {
    const { client, lists } = testClient()
    const { result } = renderFeed(client, { paginate: false })
    await resolveList(lists[0], [item('a', 1)], 'tok')
    expect(result.current.hasMore).toBe(false)
    act(() => result.current.loadMore())
    expect(lists).toHaveLength(1)
  })
})

/** Render a live feed, load its first page and open the stream. */
async function liveFeed(props: Partial<UseActivityFeedOptions> = {}, fetched: Activity[] = [item('a', 10)]) {
  const harness = testClient()
  const view = renderFeed(harness.client, { live: true, ...props })
  await resolveList(harness.lists[0], fetched)
  await waitFor(() => expect(harness.watches).toHaveLength(1))
  await waitFor(() => expect(view.result.current.liveStatus).toBe('live'))
  return { ...harness, ...view }
}

describe('useActivityFeed: live', () => {
  it('opens the watch only after the first page, with the changeSource selector', async () => {
    const { client, lists, watches } = testClient()
    const { result } = renderFeed(client, { live: true, filters: { changeSource: 'human' } })
    expect(result.current.liveStatus).toBe('off')
    expect(watches).toHaveLength(0)
    await resolveList(lists[0], [])
    await waitFor(() => expect(watches).toHaveLength(1))
    expect(watches[0]!.request.fieldSelector).toBe('spec.changeSource=human')
    expect(watches[0]!.request.scope).toEqual(scope)
  })

  it('inserts matching items at the top and drops ones that do not match', async () => {
    const { result, watches } = await liveFeed({ filters: { kinds: ['Deployment'] } })
    await act(async () => {
      watches[0]!.push({ type: 'ADDED', object: item('other-kind', 0, { kind: 'Secret' }) })
      watches[0]!.push({ type: 'ADDED', object: item('new', 0) })
    })
    await waitFor(() => expect(names(result.current.activities)).toEqual(['new', 'a']))
    expect(result.current.freshIds.has('uid-new')).toBe(true)
    expect(result.current.arrivals).toBe(1)
    expect(result.current.announcement).toBe('1 new activity')
  })

  it('drops late-published items outside the time range', async () => {
    const { result, watches } = await liveFeed({ timeRange: { start: 'now-7d' } }, [])
    await act(async () => {
      // Re-published with its original, 11-day-old timestamp.
      watches[0]!.push({ type: 'ADDED', object: makeActivity({ name: 'late', timestamp: daysAgo(11) }) })
      watches[0]!.push({ type: 'ADDED', object: item('fresh', 0) })
    })
    await waitFor(() => expect(names(result.current.activities)).toEqual(['fresh']))
  })

  it('removes deleted items', async () => {
    const { result, watches } = await liveFeed({}, [item('b', 5), item('a', 10)])
    await act(async () => {
      watches[0]!.push({ type: 'DELETED', object: item('b', 5) })
    })
    await waitFor(() => expect(names(result.current.activities)).toEqual(['a']))
  })

  it('merges the gap-fill fired when the stream opens', async () => {
    const { result, lists } = await liveFeed({}, [item('a', 10)])
    // lists[1] is the first page of the same query, fetched on open.
    expect(lists[1]!.request).toEqual(lists[0]!.request)
    await resolveList(lists[1], [item('gap', 1), item('a', 10)])
    expect(names(result.current.activities)).toEqual(['gap', 'a'])
  })

  it('drops a gap-fill response that lands after the query changed', async () => {
    const { result, lists, watches, rerender } = await liveFeed({}, [item('a', 10)])
    const oldGapFill = lists[1]!
    rerender({ live: true, filters: { kinds: ['Deployment'] } })
    expect(watches[0]!.signal.aborted).toBe(true)
    await resolveList(lists[2], [item('n', 3)])
    await waitFor(() => expect(watches).toHaveLength(2))
    await waitFor(() => expect(result.current.liveStatus).toBe('live'))
    await resolveList(lists[3], [])
    // The old query's gap-fill resolves while the new stream is open.
    await resolveList(oldGapFill, [item('stale', 0)])
    expect(names(result.current.activities)).toEqual(['n'])
  })

  it('refetches the first page instead of inserting when search applies', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { result, lists, watches } = await liveFeed({ search: 'web' })
      await resolveList(lists[1], [])
      await act(async () => {
        watches[0]!.push({ type: 'ADDED', object: item('maybe', 0) })
      })
      expect(names(result.current.activities)).toEqual(['a'])
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_600)
      })
      const gap = lists.at(-1)!
      expect(gap.request.search).toBe('web')
      await resolveList(gap, [item('maybe', 0), item('a', 10)])
      expect(names(result.current.activities)).toEqual(['maybe', 'a'])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('holds arrivals while asked, counts them, and reveals them', async () => {
    const { result, watches, rerender } = await liveFeed({ holdNew: true })
    await act(async () => {
      watches[0]!.push({ type: 'ADDED', object: item('n1', 1) })
      watches[0]!.push({ type: 'ADDED', object: item('n2', 0) })
    })
    await waitFor(() => expect(result.current.pendingCount).toBe(2))
    expect(names(result.current.activities)).toEqual(['a'])
    expect(result.current.announcement).toBe('1 new activity available above')

    let first: string | undefined
    act(() => {
      first = result.current.showPending()
    })
    expect(first).toBe('uid-n2')
    expect(result.current.pendingCount).toBe(0)
    expect(names(result.current.activities)).toEqual(['n2', 'n1', 'a'])

    await act(async () => {
      watches[0]!.push({ type: 'ADDED', object: item('n3', 0) })
    })
    await waitFor(() => expect(result.current.pendingCount).toBe(1))
    rerender({ live: true, holdNew: false })
    expect(result.current.pendingCount).toBe(0)
    expect(names(result.current.activities)[0]).toBe('n3')
  })

  it('checks a hold function at arrival time', async () => {
    let away = true
    const { result, watches } = await liveFeed({ holdNew: () => away })
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('held', 1) }))
    await waitFor(() => expect(result.current.pendingCount).toBe(1))
    away = false
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('shown', 0) }))
    await waitFor(() => expect(names(result.current.activities)).toEqual(['shown', 'a']))
    expect(result.current.pendingCount).toBe(1)
  })

  it('stops with "unavailable" when the watch is forbidden', async () => {
    const { result, watches } = await liveFeed()
    await act(async () => watches[0]!.fail(new ActivityApiError(403, 'forbidden')))
    await waitFor(() => expect(result.current.liveStatus).toBe('unavailable'))
    expect(result.current.liveError?.message).toBe('forbidden')
  })

  it('turns an ERROR event into a reconnect', async () => {
    const { result, watches } = await liveFeed()
    await act(async () => watches[0]!.push({ type: 'ERROR', object: { message: 'too old', code: 410 } as never }))
    await waitFor(() => expect(result.current.liveStatus).toBe('reconnecting'))
    expect(result.current.liveError?.message).toBe('too old')
  })

  it('stays off for user scope, closed ranges and clients without watch', async () => {
    const user = testClient()
    const a = renderHook(() => useActivityFeed({ client: user.client, scope: { type: 'user', userId: 'u' }, live: true, retry: 0 }))
    await resolveList(user.lists[0], [])

    const closed = testClient()
    const b = renderFeed(closed.client, { live: true, timeRange: { start: '2026-01-01T00:00:00Z', end: '2026-01-02T00:00:00Z' } })
    await resolveList(closed.lists[0], [])

    const noWatch = testClient({ watch: false })
    const c = renderFeed(noWatch.client, { live: true })
    await resolveList(noWatch.lists[0], [])

    expect(user.watches).toHaveLength(0)
    expect(closed.watches).toHaveLength(0)
    expect([a, b, c].map(v => v.result.current.liveStatus)).toEqual(['off', 'off', 'off'])
  })

  it('closes the stream on unmount', async () => {
    const { watches, unmount } = await liveFeed()
    unmount()
    expect(watches[0]!.signal.aborted).toBe(true)
  })
})

describe('useActivityFeed: review regressions', () => {
  it('clears the load-more spinner when a refresh aborts it and then fails', async () => {
    const { client, lists } = testClient({ watch: false })
    const { result } = renderFeed(client)
    await resolveList(lists[0], [item('a', 1)], 'c1')
    act(() => result.current.loadMore())
    expect(result.current.isFetchingMore).toBe(true)
    act(() => result.current.refresh())
    await waitFor(() => expect(lists).toHaveLength(3))
    expect(lists[1]!.signal.aborted).toBe(true)
    await act(async () => lists[2]!.reject(new ActivityApiError(500, 'boom')))
    expect(result.current.error).not.toBeNull()
    expect(result.current.isFetchingMore).toBe(false)
    // And paging still works afterwards.
    act(() => result.current.loadMore())
    expect(lists).toHaveLength(4)
  })

  it('inserts a late live item in its time position at once, even while holding', async () => {
    const { result, watches } = await liveFeed({ holdNew: true }, [item('top', 2), item('bottom', 30)])
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('late', 10) }))
    await waitFor(() => expect(names(result.current.activities)).toEqual(['top', 'late', 'bottom']))
    expect(result.current.pendingCount).toBe(0)
  })

  it('leaves late items older than the loaded window to paging', async () => {
    const harness = testClient()
    const view = renderFeed(harness.client, { live: true })
    await resolveList(harness.lists[0], [item('top', 2), item('bottom', 30)], 'more')
    await waitFor(() => expect(view.result.current.liveStatus).toBe('live'))
    await act(async () => harness.watches[0]!.push({ type: 'ADDED', object: item('ancient', 60) }))
    await act(async () => harness.watches[0]!.push({ type: 'ADDED', object: item('late', 10) }))
    await waitFor(() => expect(names(view.result.current.activities)).toEqual(['top', 'late', 'bottom']))
  })

  it('returns the same object when nothing changed, so contexts stay memoised', async () => {
    const { client, lists } = testClient({ watch: false })
    const { result, rerender } = renderFeed(client, { filters: { kinds: ['A'] } })
    await resolveList(lists[0], [item('a', 1)])
    const before = result.current
    rerender({ filters: { kinds: ['A'] } })
    expect(result.current).toBe(before)
  })

  it('drops a resourceVersion the server rejects instead of resending it', async () => {
    const { watches } = await liveFeed()
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('b', 0, { resourceVersion: '42' }) }))
    await act(async () => watches[0]!.fail(new ActivityApiError(410, 'resource version too old')))
    await waitFor(() => expect(watches).toHaveLength(2), { timeout: 3_000 })
    expect(watches[1]!.request.resourceVersion).toBeUndefined()
  })

  it('still resumes from the last resourceVersion after a server error', async () => {
    const { watches } = await liveFeed()
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('b', 0, { resourceVersion: '42' }) }))
    await act(async () => watches[0]!.fail(new ActivityApiError(503, 'unavailable')))
    await waitFor(() => expect(watches).toHaveLength(2), { timeout: 3_000 })
    expect(watches[1]!.request.resourceVersion).toBe('42')
  })

  it('slides a relative range, dropping rows that age out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { client, lists } = testClient({ watch: false })
      const { result } = renderFeed(client, { timeRange: { start: 'now-1h' } })
      await resolveList(lists[0], [item('recent', 5), item('aging', 50)])
      expect(names(result.current.activities)).toEqual(['recent', 'aging'])
      vi.setSystemTime(Date.now() + 15 * 60_000)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      await waitFor(() => expect(names(result.current.activities)).toEqual(['recent']))
    }
    finally {
      vi.useRealTimers()
    }
  })
})

describe('useActivityFeed: live buffer and reconnects', () => {
  const advance = (ms: number) => act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

  function setHidden(value: boolean) {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }

  afterEach(() => {
    // Back to jsdom's own (prototype) getter.
    delete (document as { hidden?: boolean }).hidden
    vi.useRealTimers()
  })

  it('re-anchors on page 1 when the stream buffer overflows, so paging continues from it', async () => {
    const { result, lists, watches } = await liveFeed({}, [item('a', 120)])
    // The gap-fill on open brings more than the buffer holds.
    const burst = Array.from({ length: MAX_STREAMED + 1 }, (_, i) => item(`s${i}`, 50 + i * 0.1))
    await resolveList(lists[1], burst)
    // Nothing is evicted meanwhile; page 1 is refetched.
    expect(result.current.activities).toHaveLength(MAX_STREAMED + 2)
    await waitFor(() => expect(lists).toHaveLength(3))
    expect(lists[2]!.request.continue).toBeUndefined()

    // One more arrives while the refetch is in flight.
    await act(async () => watches[0]!.push({ type: 'ADDED', object: item('newest', 0) }))
    await resolveList(lists[2], burst.slice(0, 30), 'c2')
    expect(names(result.current.activities)).toEqual(['newest', ...names(burst.slice(0, 30))])
    expect(result.current.hasMore).toBe(true)
    act(() => result.current.loadMore())
    expect(lists.at(-1)!.request.continue).toBe('c2')
  })

  it('keeps fetching while items only the server can judge stream in steadily', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { lists, watches } = await liveFeed({ search: 'web' })
    await resolveList(lists[1], [])
    const before = lists.length
    // One every 500ms for 5s: a debounce would never fire.
    for (let i = 0; i < 10; i++) {
      await act(async () => watches[0]!.push({ type: 'ADDED', object: item(`m${i}`, 0) }))
      await advance(500)
    }
    expect(lists.length - before).toBeGreaterThanOrEqual(3)
  })

  it('resumes after a clean idle close without a gap-fill, but gap-fills after an error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { lists, watches } = await liveFeed()
    await resolveList(lists[1], [])
    await advance(3_000)
    await act(async () => watches[0]!.close())
    await advance(600)
    expect(watches).toHaveLength(2)
    expect(lists).toHaveLength(2)

    await act(async () => watches[1]!.fail(new ActivityApiError(503, 'down')))
    await advance(1_100)
    expect(watches).toHaveLength(3)
    expect(lists).toHaveLength(3)
    expect(lists[2]!.request).toEqual(lists[0]!.request)
  })

  it('closes the stream while the tab is hidden and catches up on return', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result, lists, watches } = await liveFeed()
    await resolveList(lists[1], [])
    setHidden(true)
    expect(watches[0]!.signal.aborted).toBe(true)
    await advance(5_000)
    expect(watches).toHaveLength(1)

    setHidden(false)
    await waitFor(() => expect(watches).toHaveLength(2))
    await waitFor(() => expect(lists).toHaveLength(3))
    expect(result.current.liveStatus).toBe('live')
  })

  it('tries again from "error" when the browser comes back online or the tab is shown', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result, watches } = await liveFeed()
    // Each stream fails as soon as it opens, so the retry budget runs out.
    const gaveUp = () => result.current.liveStatus === 'error'
    const failUntilError = async () => {
      for (let attempt = 0; attempt < 20 && !gaveUp(); attempt++) {
        const open = watches.length
        await act(async () => watches.at(-1)!.fail(new ActivityApiError(503, 'down')))
        for (let s = 0; s < 31 && watches.length === open && !gaveUp(); s++)
          await advance(1_000)
      }
    }
    await failUntilError()
    expect(result.current.liveStatus).toBe('error')
    const count = watches.length

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(watches).toHaveLength(count + 1))
    await waitFor(() => expect(result.current.liveStatus).toBe('live'))

    await failUntilError()
    expect(result.current.liveStatus).toBe('error')
    const again = watches.length
    setHidden(false)
    await waitFor(() => expect(watches).toHaveLength(again + 1))
  })
})
