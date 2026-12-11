import type { SetActivitySearchParams } from '../hooks/use-activity-url-state'
import type { ActivityUrlState, ActivityUrlStateOptions } from '../utils/url-state'
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useActivityUrlState } from '../hooks/use-activity-url-state'
import { buildActivityCel } from '../utils/filters'
import { activityUrlStateKey, MAX_URL_LIST_VALUES, parseActivityUrlState, writeActivityUrlState } from '../utils/url-state'

const options: ActivityUrlStateOptions = { defaultFilters: { changeSource: 'all' } }
const defaults: ActivityUrlState = {
  filters: { changeSource: 'all' },
  timeRange: { start: 'now-7d' },
  groupByResource: false,
  selectedName: null,
}

describe('uRL state', () => {
  it('round-trips filters, exclusions, time range, grouping and the open activity', () => {
    const state: ActivityUrlState = {
      filters: {
        changeSource: 'human',
        search: 'tls cert',
        verbs: ['delete'],
        kinds: ['Secret', 'HTTPProxy'],
        actors: ['alice@acme.dev'],
        names: ['a,b'],
        exclude: { actors: ['bot@acme.dev'], kinds: ['Domain'] },
      },
      timeRange: { start: '2026-10-01T00:00:00Z', end: '2026-10-02T00:00:00Z' },
      groupByResource: true,
      selectedName: 'act-007',
    }
    const params = writeActivityUrlState(new URLSearchParams('uid=abc'), state, options)
    expect(params.get('uid')).toBe('abc')
    expect(parseActivityUrlState(new URLSearchParams(params.toString()), options)).toEqual(state)
  })

  it('omits defaults and keeps unrelated params', () => {
    const params = writeActivityUrlState(new URLSearchParams('uid=abc&tab=x'), defaults, options)
    expect(params.toString()).toBe('uid=abc&tab=x')
    expect(parseActivityUrlState(params, options)).toEqual(defaults)
  })

  it('ignores invalid values', () => {
    const state = parseActivityUrlState(new URLSearchParams('source=bogus&q=x'), options)
    expect(state.filters).toEqual({ changeSource: 'all', search: 'x' })
  })

  it('only touches the parts it is given', () => {
    const params = writeActivityUrlState('q=keep&from=now-1h&activity=a1', { groupByResource: true }, options)
    expect(params.toString()).toBe('q=keep&from=now-1h&activity=a1&group=1')
    expect(writeActivityUrlState(params, { selectedName: null }, options).has('activity')).toBe(false)
  })

  it('prefixes every key', () => {
    const params = writeActivityUrlState('q=app', { ...defaults, filters: { search: 'x', kinds: ['A'] } }, { prefix: 'a.' })
    expect(params.toString()).toBe('q=app&a.q=x&a.kinds=A')
    expect(parseActivityUrlState(params, { prefix: 'a.' }).filters).toEqual({ search: 'x', kinds: ['A'] })
    expect(activityUrlStateKey(params, { prefix: 'a.' })).toBe('a.q=x&a.kinds=A')
  })
})

describe('uRL hardening', () => {
  it('drops unknown verbs, sources and prototype keys without throwing', () => {
    const state = parseActivityUrlState(
      new URLSearchParams('verbs=foo&verbs=delete&not_verbs=toString&not_verbs=__proto__&source=constructor&group=yes'),
      options,
    )
    expect(state.filters.verbs).toEqual(['delete'])
    expect(state.filters.exclude).toBeUndefined()
    expect(state.filters.changeSource).toBe('all')
    expect(state.groupByResource).toBe(false)
    expect(() => buildActivityCel({ filters: state.filters })).not.toThrow()
  })

  it('accepts relative time ranges and rejects garbage', () => {
    expect(parseActivityUrlState(new URLSearchParams('from=now-2d&to=now-1d'), options).timeRange).toEqual({ start: 'now-2d', end: 'now-1d' })
    expect(parseActivityUrlState(new URLSearchParams('from=garbage'), options).timeRange).toEqual(defaults.timeRange)
  })

  it('de-duplicates repeated values', () => {
    expect(parseActivityUrlState(new URLSearchParams('actors=a&actors=a&actors=b'), options).filters.actors).toEqual(['a', 'b'])
  })

  it('keeps at most MAX_URL_LIST_VALUES values per list', () => {
    const params = new URLSearchParams()
    for (let i = 0; i < MAX_URL_LIST_VALUES + 25; i++) {
      params.append('kinds', `Kind${i}`)
      params.append('not_actors', `user${i}@example.com`)
    }
    const { filters } = parseActivityUrlState(params, options)
    expect(filters.kinds).toHaveLength(MAX_URL_LIST_VALUES)
    expect(filters.kinds?.[0]).toBe('Kind0')
    expect(filters.exclude?.actors).toHaveLength(MAX_URL_LIST_VALUES)
  })

  it('overrides defaults per key, and an empty list clears a default', () => {
    const withKinds: ActivityUrlStateOptions = { defaultFilters: { changeSource: 'all', kinds: ['Secret'] } }
    // ?activity= alone keeps the default filters.
    expect(parseActivityUrlState(new URLSearchParams('activity=x'), withKinds).filters.kinds).toEqual(['Secret'])
    // Clearing writes kinds= and reads back as none.
    const cleared = writeActivityUrlState(new URLSearchParams(), { filters: { changeSource: 'all' } }, withKinds)
    expect(cleared.toString()).toBe('kinds=')
    expect(parseActivityUrlState(cleared, withKinds).filters.kinds).toBeUndefined()
  })

  it('keeps search text untrimmed', () => {
    const p = writeActivityUrlState(new URLSearchParams(), { filters: { changeSource: 'all', search: 'foo ' } }, options)
    expect(parseActivityUrlState(p, options).filters.search).toBe('foo ')
  })
})

describe('useActivityUrlState', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('reads and writes window.location, keeping app params', () => {
    window.history.replaceState(null, '', '/feed?tab=activity&kinds=Secret')
    const { result } = renderHook(() => useActivityUrlState())
    // System activity is hidden by default, and that default stays out of the URL.
    expect(result.current.filters).toEqual({ changeSource: 'human', kinds: ['Secret'] })

    act(() => result.current.onFiltersChange(f => ({ ...f, actors: ['alice'] })))
    expect(window.location.search).toBe('?tab=activity&kinds=Secret&actors=alice')
    expect(result.current.filters).toEqual({ changeSource: 'human', kinds: ['Secret'], actors: ['alice'] })

    act(() => result.current.onTimeRangeChange({ start: 'now-24h' }))
    act(() => result.current.onSelectedNameChange('act-1'))
    expect(result.current.timeRange).toEqual({ start: 'now-24h' })
    expect(result.current.selectedName).toBe('act-1')
    expect(window.location.search).toContain('from=now-24h')
  })

  it('replaces the history entry by default and pushes when asked', () => {
    window.history.replaceState(null, '', '/feed')
    const before = window.history.length
    const { result } = renderHook(() => useActivityUrlState({ history: 'push' }))
    act(() => result.current.onGroupByResourceChange(true))
    expect(window.history.length).toBe(before + 1)
    expect(result.current.groupByResource).toBe(true)
  })

  it('uses router search params when given', () => {
    let params = new URLSearchParams('q=tls')
    const calls: boolean[] = []
    const setSearchParams: SetActivitySearchParams = (update, opts) => {
      params = update(params)
      calls.push(opts?.replace ?? true)
    }
    const { result, rerender } = renderHook(() => useActivityUrlState({ searchParams: params, setSearchParams }))
    expect(result.current.filters.search).toBe('tls')
    act(() => result.current.onFiltersChange(f => ({ ...f, search: 'dns' })))
    rerender()
    expect(params.toString()).toBe('q=dns')
    expect(result.current.filters.search).toBe('dns')
    expect(calls).toEqual([true])
  })

  it('keeps the same state object when an unrelated param changes, even with inline defaults', () => {
    let params = new URLSearchParams('q=x')
    const { result, rerender } = renderHook(() => useActivityUrlState({
      searchParams: params,
      setSearchParams: () => {},
      defaultFilters: { changeSource: 'all' },
    }))
    const first = result.current.filters
    params = new URLSearchParams('q=x&tab=other')
    rerender()
    expect(result.current.filters).toBe(first)
  })

  it('round-trips showing system activity against the hidden-by-default filter', () => {
    let params = new URLSearchParams()
    const setSearchParams: SetActivitySearchParams = (update) => {
      params = update(params)
    }
    const { result, rerender } = renderHook(() => useActivityUrlState({ searchParams: params, setSearchParams }))
    expect(result.current.filters.changeSource).toBe('human')

    // Removing the "Hide system activity" chip is written explicitly…
    act(() => result.current.onFiltersChange(f => ({ ...f, changeSource: 'all' })))
    rerender()
    expect(params.toString()).toBe('source=all')
    expect(result.current.filters.changeSource).toBe('all')

    // …and putting it back returns to a clean URL.
    act(() => result.current.onFiltersChange(f => ({ ...f, changeSource: 'human' })))
    rerender()
    expect(params.toString()).toBe('')
    expect(result.current.filters.changeSource).toBe('human')
  })

  it('lets a host opt out of the default with defaultFilters', () => {
    const { result } = renderHook(() => useActivityUrlState({ searchParams: new URLSearchParams(), setSearchParams: () => {}, defaultFilters: {} }))
    expect(result.current.filters).toEqual({})
  })
})
