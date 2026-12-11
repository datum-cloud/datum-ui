import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useActivityClock } from '../hooks/use-activity-clock'
import {
  activityClockSubscribers as clockSubscribers,
  getActivityClock as getClock,
  subscribeActivityClock as subscribeClock,
  ACTIVITY_CLOCK_TICK_MS as TICK_MS,
} from '../utils/clock'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('shared clock', () => {
  it('ticks every 30s for all subscribers on one interval, and stops when idle', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'))
    const setInterval = vi.spyOn(globalThis, 'setInterval')
    const a = vi.fn()
    const b = vi.fn()
    const offA = subscribeClock(a)
    const offB = subscribeClock(b)
    expect(setInterval).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(TICK_MS)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    expect(getClock()).toBe(new Date('2026-11-01T00:00:30Z').getTime())
    offA()
    offB()
    expect(clockSubscribers()).toBe(0)
    vi.advanceTimersByTime(TICK_MS * 3)
    expect(a).toHaveBeenCalledTimes(1)
  })
})

describe('useActivityClock', () => {
  it('subscribes while mounted', () => {
    const { result, unmount } = renderHook(() => useActivityClock())
    expect(typeof result.current).toBe('number')
    expect(clockSubscribers()).toBe(1)
    unmount()
    expect(clockSubscribers()).toBe(0)
  })
})
