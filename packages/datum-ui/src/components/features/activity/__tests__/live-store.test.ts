import type { ActivityLiveAddContext } from '../utils/live-store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActivityLiveStore, MAX_STREAMED, MAX_STREAMED_HARD } from '../utils/live-store'
import { makeActivity } from './helpers'

function at(name: string, minute: number) {
  return makeActivity({ name, timestamp: new Date(Date.UTC(2026, 9, 30, 12, minute)).toISOString() })
}

function ctx(overrides: Partial<ActivityLiveAddContext> = {}): ActivityLiveAddContext {
  return {
    isFetched: () => false,
    newestFetched: Date.UTC(2026, 9, 30, 12, 10),
    hold: false,
    ...overrides,
  }
}

afterEach(() => vi.useRealTimers())

describe('activity live store', () => {
  it('shows new arrivals at once and marks them fresh', () => {
    const store = createActivityLiveStore()
    store.add([at('a', 20)], ctx())
    const snap = store.getSnapshot()
    expect(snap.streamed.map(a => a.metadata.name)).toEqual(['a'])
    expect([...snap.fresh.keys()]).toEqual(['uid-a'])
    expect(snap.held.size).toBe(0)
    expect(snap.arrivals).toBe(1)
    expect(snap.announcement).toBe('1 new activity')
  })

  it('holds arrivals and reveals them newest-first', () => {
    const store = createActivityLiveStore()
    store.add([at('a', 20)], ctx({ hold: true }))
    store.add([at('b', 21)], ctx({ hold: true }))
    expect([...store.getSnapshot().held]).toEqual(['uid-a', 'uid-b'])
    expect(store.reveal()).toBe('uid-b')
    expect(store.getSnapshot().held.size).toBe(0)
    expect([...store.getSnapshot().fresh.keys()]).toEqual(['uid-a', 'uid-b'])
    expect(store.reveal()).toBeUndefined()
  })

  it('keeps the snapshot when nothing is new', () => {
    const store = createActivityLiveStore()
    store.add([at('a', 20)], ctx())
    const before = store.getSnapshot()
    store.add([at('a', 20)], ctx())
    store.add([at('f', 20)], ctx({ isFetched: id => id === 'uid-f' }))
    store.add([], ctx())
    expect(store.getSnapshot()).toBe(before)
  })

  it('inserts a late item inside the loaded window at once, never held', () => {
    // A late arrival: older than the top row (12:10) but newer than the oldest
    // loaded row (12:00), e.g. one that reached storage after the list ran.
    const store = createActivityLiveStore()
    store.add([at('late', 5)], ctx({ oldestFetched: Date.UTC(2026, 9, 30, 12, 0), hold: true }))
    const snap = store.getSnapshot()
    expect(snap.streamed.map(a => a.metadata.name)).toEqual(['late'])
    expect(snap.held.size).toBe(0)
    expect([...snap.fresh.keys()]).toEqual(['uid-late'])
    expect(snap.arrivals).toBe(1)
  })

  it('drops late items older than the loaded window, unless there are no more pages', () => {
    const store = createActivityLiveStore()
    const window = { oldestFetched: Date.UTC(2026, 9, 30, 12, 5) }
    const before = store.getSnapshot()
    store.add([at('ancient', 1)], ctx(window))
    expect(store.getSnapshot()).toBe(before)

    store.add([at('ancient', 1)], ctx({ ...window, complete: true }))
    expect(store.getSnapshot().streamed.map(a => a.metadata.name)).toEqual(['ancient'])
  })

  it('holds arrivals above the top row but inserts late ones in the same batch', () => {
    const store = createActivityLiveStore()
    store.add([at('new', 20), at('late', 5)], ctx({ oldestFetched: Date.UTC(2026, 9, 30, 12, 0), hold: true }))
    const snap = store.getSnapshot()
    expect([...snap.held]).toEqual(['uid-new'])
    expect([...snap.fresh.keys()]).toEqual(['uid-late'])
  })

  it('reveals with the newest held item as the focus target, whatever the arrival order', () => {
    const store = createActivityLiveStore()
    // A gap-fill hands over a page newest first.
    store.add([at('n3', 30), at('n2', 25), at('n1', 20)], ctx({ hold: true }))
    expect(store.reveal()).toBe('uid-n3')
    expect(store.getSnapshot().held.size).toBe(0)
  })

  it('asks to re-anchor past the cap instead of evicting, and caps only memory', () => {
    const store = createActivityLiveStore()
    store.add(Array.from({ length: MAX_STREAMED }, (_, i) => at(`x${i}`, 30)), ctx())
    expect(store.getSnapshot().overflowed).toBe(false)
    store.add([at('one-more', 31)], ctx())
    expect(store.getSnapshot().streamed).toHaveLength(MAX_STREAMED + 1)
    expect(store.getSnapshot().overflowed).toBe(true)
    store.add(Array.from({ length: MAX_STREAMED_HARD }, (_, i) => at(`y${i}`, 32)), ctx())
    expect(store.getSnapshot().streamed).toHaveLength(MAX_STREAMED_HARD)
  })

  it('rebases onto a fresh first page: keeps newer and in-window items, drops the rest', () => {
    const store = createActivityLiveStore()
    store.add([at('newer', 40), at('on-page', 35), at('in-window', 33), at('older', 20)], ctx({ hold: true }))
    store.add(Array.from({ length: MAX_STREAMED }, (_, i) => at(`x${i}`, 15)), ctx())
    expect(store.getSnapshot().overflowed).toBe(true)
    const page = new Set(['uid-on-page'])
    store.rebase({ isFetched: id => page.has(id), oldestFetched: Date.UTC(2026, 9, 30, 12, 30), complete: false })
    const snap = store.getSnapshot()
    expect(snap.streamed.map(a => a.metadata.name)).toEqual(['newer', 'in-window'])
    expect(snap.overflowed).toBe(false)
    // Held ids survive while they're still somewhere in the list.
    expect([...snap.held].sort()).toEqual(['uid-in-window', 'uid-newer', 'uid-on-page'])

    store.add(Array.from({ length: MAX_STREAMED }, (_, i) => at(`z${i}`, 50)), ctx())
    store.clearOverflow()
    expect(store.getSnapshot().overflowed).toBe(false)
  })

  it('records deletions, resets per query, and clears fresh ids', () => {
    const store = createActivityLiveStore()
    store.add([at('a', 20)], ctx())
    store.remove('uid-a')
    store.remove('uid-a')
    expect([...store.getSnapshot().deleted]).toEqual(['uid-a'])
    store.clearFresh()
    expect(store.getSnapshot().fresh.size).toBe(0)
    store.reset('connecting')
    const snap = store.getSnapshot()
    expect(snap.status).toBe('connecting')
    expect(snap.streamed).toEqual([])
    expect(snap.deleted.size).toBe(0)
  })

  it('notifies subscribers and stops after unsubscribe', () => {
    const store = createActivityLiveStore()
    const listener = vi.fn()
    const off = store.subscribe(listener)
    store.setStatus('live')
    store.setStatus('live')
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    store.setStatus('error', new Error('x'))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().error?.message).toBe('x')
  })

  it('coalesces announcements and disposes its timer', () => {
    vi.useFakeTimers()
    const store = createActivityLiveStore()
    store.add([at('a', 20)], ctx())
    store.add([at('b', 21)], ctx({ hold: true }))
    expect(store.getSnapshot().announcement).toBe('1 new activity')
    vi.advanceTimersByTime(10_000)
    expect(store.getSnapshot().announcement).toBe('1 new activity available above')
    store.add([at('c', 22)], ctx())
    store.add([at('d', 23)], ctx())
    store.dispose()
    vi.advanceTimersByTime(20_000)
    expect(store.getSnapshot().announcement).toBe('1 new activity available above')
  })
})
