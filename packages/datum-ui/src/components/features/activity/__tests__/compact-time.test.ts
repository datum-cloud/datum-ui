import { describe, expect, it } from 'vitest'
import { compactTime, compactTimeAgo } from '../utils/compact-time'

const now = new Date('2026-11-12T12:00:00').getTime()
const ago = (ms: number) => new Date(now - ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('compactTime', () => {
  it('counts minutes, hours and days for a week', () => {
    expect(compactTime(ago(20_000), now)).toEqual({ text: 'now', relative: true })
    expect(compactTime(ago(3 * MIN), now)?.text).toBe('3m')
    expect(compactTime(ago(59 * MIN), now)?.text).toBe('59m')
    expect(compactTime(ago(2 * HOUR + 30 * MIN), now)?.text).toBe('2h')
    expect(compactTime(ago(6 * DAY + 23 * HOUR), now)?.text).toBe('6d')
  })

  it('switches to a short date after seven days, with the year when it differs', () => {
    expect(compactTime(ago(7 * DAY), now)).toEqual({ text: '5 Nov', relative: false })
    expect(compactTime('2025-03-02T10:00:00', now)?.text).toBe('2 Mar 2025')
  })

  it('reads clock skew as now and tolerates bad input', () => {
    expect(compactTime(ago(-5 * MIN), now)?.text).toBe('now')
    expect(compactTime(undefined, now)).toBeUndefined()
    expect(compactTime('nope', now)).toBeUndefined()
  })

  it('phrases it for a sentence', () => {
    expect(compactTimeAgo(ago(3 * MIN), now)).toBe('3m ago')
    expect(compactTimeAgo(ago(10_000), now)).toBe('just now')
    expect(compactTimeAgo(ago(9 * DAY), now)).toBe('on 3 Nov')
  })
})
