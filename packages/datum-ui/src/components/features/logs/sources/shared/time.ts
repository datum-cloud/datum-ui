import type { LogTimeRange } from '../../types'

/** Relative API bounds for the `LOG_TIME_PRESETS` keys. */
const PRESET_START: Readonly<Record<string, string>> = {
  'last-15m': 'now-15m',
  'last-30m': 'now-30m',
  'last-1h': 'now-1h',
  'last-3h': 'now-3h',
  'last-6h': 'now-6h',
  'last-12h': 'now-12h',
  'last-24h': 'now-24h',
  'last-7d': 'now-7d',
}

/** The bounds an Activity API query takes, and whether the window runs to "now". */
export interface SourceTimeBounds {
  /** Relative (`now-24h`) or RFC3339. */
  startTime: string
  /** `now` or RFC3339. */
  endTime: string
  /** The window slides with the clock: live updates make sense. */
  openEnded: boolean
}

/**
 * A `LogTimeRange` as API bounds. A preset becomes a relative window
 * (`now-24h` … `now`), so the query stays "the last 24 hours" and its key
 * doesn't change every time the range is re-resolved; a hand-picked range is
 * sent as its two timestamps.
 */
export function logTimeRangeToApi(range: LogTimeRange): SourceTimeBounds {
  const start = range.preset ? PRESET_START[range.preset] : undefined
  if (start)
    return { startTime: start, endTime: 'now', openEnded: true }
  return { startTime: range.from, endTime: range.to, openEnded: false }
}

/** A last-24-hours `LogTimeRange`, the default window for events and audit logs. */
export function lastTwentyFourHours(now = new Date()): LogTimeRange {
  return {
    from: new Date(now.getTime() - 86_400_000).toISOString(),
    to: now.toISOString(),
    preset: 'last-24h',
  }
}

/** Nanoseconds since the epoch as a decimal string, from an ISO timestamp. */
export function isoToNs(iso: string | undefined): { date: Date, ns: string } {
  const ms = iso ? Date.parse(iso) : Number.NaN
  const safe = Number.isNaN(ms) ? 0 : ms
  return { date: new Date(safe), ns: (BigInt(safe) * 1_000_000n).toString() }
}
