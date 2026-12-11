import type { SourcePage } from '../sources/shared/use-paged-source'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ActivityApiError } from '../../activity/client/errors'
import { usePagedSource } from '../sources/shared/use-paged-source'
import { useAuditLogsUrlState, useEventsUrlState } from '../sources/url-state'
import { MAX_URL_FILTER_VALUES, parseLogsUrlState, writeLogsUrlState } from '../utils/url-state'

function pages(total: number, size: number) {
  return vi.fn(async (cursor: string | undefined): Promise<SourcePage<number>> => {
    const offset = cursor ? Number(cursor) : 0
    const items = Array.from({ length: Math.min(size, total - offset) }, (_, i) => offset + i)
    return { items, continue: offset + size < total ? String(offset + size) : undefined }
  })
}

describe('usePagedSource', () => {
  it('loads page one, then follows continue tokens until the last page', async () => {
    const fetchPage = pages(5, 2)
    const { result } = renderHook(() => usePagedSource({ queryKey: 'q', fetchPage, retry: 0 }))
    expect(result.current.isLoading).toBe(true)
    await waitFor(() => expect(result.current.items).toEqual([0, 1]))
    expect(result.current.hasMore).toBe(true)
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.items).toEqual([0, 1, 2, 3]))
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.items).toEqual([0, 1, 2, 3, 4]))
    expect(result.current.hasMore).toBe(false)
    expect(fetchPage.mock.calls.map(c => c[0])).toEqual([undefined, '2', '4'])
  })

  it('keeps the previous query\'s rows, marked stale, until the new one lands', async () => {
    let resolveNext: ((page: SourcePage<string>) => void) | undefined
    const fetchPage = vi.fn((_cursor: string | undefined) => new Promise<SourcePage<string>>((resolve) => {
      resolveNext = resolve
    }))
    const { result, rerender } = renderHook(({ key }) => usePagedSource({ queryKey: key, fetchPage, retry: 0 }), { initialProps: { key: 'a' } })
    act(() => resolveNext!({ items: ['a1'] }))
    await waitFor(() => expect(result.current.items).toEqual(['a1']))
    rerender({ key: 'b' })
    expect(result.current.items).toEqual(['a1'])
    expect(result.current.isStale).toBe(true)
    expect(result.current.isLoading).toBe(false)
    act(() => resolveNext!({ items: ['b1'] }))
    await waitFor(() => expect(result.current.items).toEqual(['b1']))
    expect(result.current.isStale).toBe(false)
  })

  it('starts over from page one when the server rejects the cursor', async () => {
    let failNext = false
    const fetchPage = vi.fn(async (cursor: string | undefined): Promise<SourcePage<number>> => {
      if (cursor && failNext)
        throw new ActivityApiError(422, 'cursor expired after 1h0m0s')
      return { items: cursor ? [2] : [1], continue: 'c' }
    })
    const { result } = renderHook(() => usePagedSource({ queryKey: 'q', fetchPage, retry: 0 }))
    await waitFor(() => expect(result.current.items).toEqual([1]))
    failNext = true
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.loadMoreError).not.toBeNull())
    act(() => result.current.loadMore())
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(3))
    expect(fetchPage.mock.calls[2]![0]).toBeUndefined()
  })

  it('reports a first-page error, and keeps rows when a refresh fails', async () => {
    let fail = false
    const fetchPage = vi.fn(async (): Promise<SourcePage<number>> => {
      if (fail)
        throw new ActivityApiError(400, 'bad filter')
      return { items: [1] }
    })
    const { result } = renderHook(() => usePagedSource({ queryKey: 'q', fetchPage, retry: 0 }))
    await waitFor(() => expect(result.current.items).toEqual([1]))
    fail = true
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.error?.message).toBe('bad filter'))
    expect(result.current.items).toEqual([1])
  })

  it('fetches nothing for a null key', () => {
    const fetchPage = pages(1, 1)
    const { result } = renderHook(() => usePagedSource({ queryKey: null, fetchPage }))
    expect(fetchPage).not.toHaveBeenCalled()
    expect(result.current.isLoading).toBe(false)
  })
})

function useRouterParams(initial = '') {
  const [params, setParams] = useState(() => new URLSearchParams(initial))
  return {
    searchParams: params,
    setSearchParams: (update: (prev: URLSearchParams) => URLSearchParams) => setParams(prev => update(prev)),
  }
}

describe('source URL state', () => {
  it('round-trips event filters, search and a preset range through the query string', () => {
    const written = writeLogsUrlState('', {
      filters: { type: ['Warning'], reason: ['BackOff', 'FailedMount'] },
      search: 'tls',
      timeRange: { from: '', to: '', preset: 'last-1h' },
    }, { defaultTimeRange: { from: '', to: '', preset: 'last-24h' } })
    expect(written.toString()).toBe('range=last-1h&filter=type%3AWarning&filter=reason%3ABackOff&filter=reason%3AFailedMount&q=tls')
    const parsed = parseLogsUrlState(written)
    expect(parsed.filters).toEqual({ type: ['Warning'], reason: ['BackOff', 'FailedMount'] })
    expect(parsed.search).toBe('tls')
    expect(parsed.timeRange.preset).toBe('last-1h')
  })

  it('caps the values a link can carry per filter', () => {
    const many = Array.from({ length: MAX_URL_FILTER_VALUES + 20 }, (_, i) => `filter=reason:r${i}`).join('&')
    expect(parseLogsUrlState(`${many}&filter=kind:${'x'.repeat(600)}`).filters).toEqual({
      reason: Array.from({ length: MAX_URL_FILTER_VALUES }, (_, i) => `r${i}`),
    })
  })

  it('defaults events to the last 24 hours, kept out of the URL', () => {
    const { result } = renderHook(() => {
      const router = useRouterParams()
      return { router, view: useEventsUrlState(router) }
    })
    expect(result.current.view.timeRange.preset).toBe('last-24h')
    act(() => result.current.view.onFiltersChange({ type: ['Warning'] }))
    expect(result.current.router.searchParams.toString()).toBe('filter=type%3AWarning')
    act(() => result.current.view.onTimeRangeChange({ from: '', to: '', preset: 'last-24h' }))
    expect(result.current.router.searchParams.has('range')).toBe(false)
  })

  it('keeps the audit CEL filter in `cel=`, and drops an overlong one', () => {
    const { result } = renderHook(() => {
      const router = useRouterParams('other=1')
      return { router, view: useAuditLogsUrlState({ ...router, prefix: 'audit.' }) }
    })
    expect(result.current.view.cel).toBe('')
    act(() => result.current.view.onCelChange('verb == \'delete\''))
    expect(result.current.router.searchParams.get('audit.cel')).toBe('verb == \'delete\'')
    expect(result.current.router.searchParams.get('other')).toBe('1')
    expect(result.current.view.cel).toBe('verb == \'delete\'')
    act(() => result.current.view.onCelChange(''))
    expect(result.current.router.searchParams.has('audit.cel')).toBe(false)

    const long = renderHook(() => useAuditLogsUrlState(useRouterParams(`cel=${'x'.repeat(2001)}`)))
    expect(long.result.current.cel).toBe('')
  })
})
