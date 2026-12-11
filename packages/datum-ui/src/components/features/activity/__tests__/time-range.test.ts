import { describe, expect, it } from 'vitest'
import { matchActivity } from '../utils/filters'
import {
  activityTimePreset,
  activityTimeRangeFromPicker,
  activityTimeRangeLabel,
  activityTimeRangeToPicker,
  inTimeRange,
  isOpenEndedTimeRange,
  resolveActivityTimeBound,
} from '../utils/time-range'
import { makeActivity } from './helpers'

describe('time range presets', () => {
  it('maps presets to relative API bounds and back', () => {
    expect(activityTimeRangeFromPicker({ from: 'x', to: 'y', preset: 'last-24h' }, { start: 'now-7d' })).toEqual({ start: 'now-24h' })
    expect(activityTimeRangeFromPicker({ from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' }, { start: 'now-7d' }))
      .toEqual({ start: '2026-01-01T00:00:00Z', end: '2026-01-02T00:00:00Z' })
    expect(activityTimeRangeFromPicker(null, { start: 'now-7d' })).toEqual({ start: 'now-7d' })
    expect(activityTimePreset({ start: 'now-7d' })?.label).toBe('Last 7 days')
    expect(activityTimeRangeLabel({ start: 'now-30d' })).toBe('Last 30 days')
  })

  it('knows when live updates make sense', () => {
    expect(isOpenEndedTimeRange({ start: 'now-1h' })).toBe(true)
    expect(isOpenEndedTimeRange({ start: 'now-1h', end: 'now' })).toBe(true)
    expect(isOpenEndedTimeRange({ start: 'a', end: '2026-01-01T00:00:00Z' })).toBe(false)
  })

  it('resolves relative and absolute bounds', () => {
    const now = Date.parse('2026-11-02T12:00:00Z')
    expect(resolveActivityTimeBound('now-2d', now)?.toISOString()).toBe('2026-10-31T12:00:00.000Z')
    expect(resolveActivityTimeBound('now', now)?.toISOString()).toBe('2026-11-02T12:00:00.000Z')
    expect(resolveActivityTimeBound('garbage', now)).toBeUndefined()
  })

  it('gives the picker a preset key for relative ranges and never throws', () => {
    expect(activityTimeRangeToPicker({ start: 'now-24h' }).preset).toBe('last-24h')
    expect(() => activityTimeRangeToPicker({ start: 'now-2d', end: 'now-1d' })).not.toThrow()
    expect(() => activityTimeRangeToPicker({ start: 'garbage', end: 'also-bad' })).not.toThrow()
  })
})

describe('time range guard', () => {
  const now = Date.parse('2026-11-02T12:00:00Z')
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

  it('keeps items inside the range and drops older ones', () => {
    expect(inTimeRange(daysAgo(2), { start: 'now-7d' }, now)).toBe(true)
    expect(inTimeRange(daysAgo(11), { start: 'now-7d' }, now)).toBe(false)
    expect(inTimeRange(daysAgo(19), { start: 'now-7d' }, now)).toBe(false)
    expect(inTimeRange(undefined, { start: 'now-7d' }, now)).toBe(true)
  })

  it('respects an absolute end', () => {
    const range = { start: '2026-10-01T00:00:00Z', end: '2026-10-10T00:00:00Z' }
    expect(inTimeRange('2026-10-05T00:00:00Z', range, now)).toBe(true)
    expect(inTimeRange('2026-10-20T00:00:00Z', range, now)).toBe(false)
  })

  it('never lets a streamed item outside the range match', () => {
    const old = makeActivity({ name: 'old', timestamp: new Date(Date.now() - 19 * 86_400_000).toISOString() })
    const fresh = makeActivity({ name: 'new', timestamp: new Date().toISOString() })
    expect(matchActivity(old, { timeRange: { start: 'now-7d' } })).toBe('no-match')
    expect(matchActivity(fresh, { timeRange: { start: 'now-7d' } })).toBe('match')
  })
})
