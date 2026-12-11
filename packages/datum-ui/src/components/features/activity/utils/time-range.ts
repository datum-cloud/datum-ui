import type { PickerPreset } from '../../picker/types'
import type { ActivityTimeRange } from '../types'

/**
 * A relative window. Presets map to relative API bounds (`now-24h`), so a
 * feed stays "the last 24 hours" rather than freezing at the moment it was
 * picked, and the range object is stable enough to key requests on.
 */
export interface ActivityTimePreset {
  key: string
  label: string
  /** API start bound, e.g. `now-24h`. */
  start: string
  ms: number
}

export const ACTIVITY_TIME_PRESETS: readonly ActivityTimePreset[] = [
  { key: 'last-1h', label: 'Last hour', start: 'now-1h', ms: 3_600_000 },
  { key: 'last-24h', label: 'Last 24 hours', start: 'now-24h', ms: 86_400_000 },
  { key: 'last-7-days', label: 'Last 7 days', start: 'now-7d', ms: 7 * 86_400_000 },
  { key: 'last-30-days', label: 'Last 30 days', start: 'now-30d', ms: 30 * 86_400_000 },
]

/** The same presets in the `picker` shape, for `DateTimeRangePicker`. */
export const ACTIVITY_PICKER_PRESETS: readonly PickerPreset[] = ACTIVITY_TIME_PRESETS.map(p => ({
  key: p.key,
  label: p.label,
  getRange: () => {
    const to = new Date()
    return { from: new Date(to.getTime() - p.ms), to }
  },
}))

/** Default feed window: the last 7 days. */
export const DEFAULT_ACTIVITY_TIME_RANGE: ActivityTimeRange = { start: 'now-7d' }

/** The preset a range came from, if it is one. */
export function activityTimePreset(range: ActivityTimeRange): ActivityTimePreset | undefined {
  if (range.end && range.end !== 'now')
    return undefined
  return ACTIVITY_TIME_PRESETS.find(p => p.start === range.start)
}

const UNIT_MS = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 } as const
const RELATIVE = /^now(?:-(\d+)([smhdw]))?$/

/** A relative bound (`now`, `now-2d`), which moves with the clock. */
export function isRelativeTimeBound(value: string | undefined): boolean {
  return !!value && RELATIVE.test(value.trim())
}

/** A bound as a Date: `now`, `now-2d`, or RFC3339. Undefined when invalid. */
export function resolveActivityTimeBound(value: string | undefined, now: number = Date.now()): Date | undefined {
  if (!value)
    return undefined
  const rel = RELATIVE.exec(value.trim())
  if (rel) {
    const n = rel[1] ? Number(rel[1]) : 0
    const unit = (rel[2] ?? 's') as keyof typeof UNIT_MS
    return new Date(now - n * UNIT_MS[unit])
  }
  const t = Date.parse(value)
  return Number.isNaN(t) ? undefined : new Date(t)
}

/** A bound the API accepts: relative (`now-2d`) or a parseable date. */
export function isValidActivityTimeBound(value: string | undefined): boolean {
  return resolveActivityTimeBound(value) !== undefined
}

/** Human label for a range: the preset name, or both bounds. */
export function activityTimeRangeLabel(range: ActivityTimeRange): string {
  const preset = activityTimePreset(range)
  if (preset)
    return preset.label
  const fmt = (v: string) => {
    if (RELATIVE.test(v.trim()))
      return v.trim()
    const d = resolveActivityTimeBound(v)
    return !d
      ? v
      : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  }
  return `${fmt(range.start)} – ${range.end ? fmt(range.end) : 'now'}`
}

/**
 * Range → picker value (absolute ISO strings, plus the preset key). Invalid
 * ranges fall back to the last 7 days rather than throwing.
 */
export function activityTimeRangeToPicker(range: ActivityTimeRange): { from: string, to: string, preset?: string } {
  const preset = activityTimePreset(range)
  const now = Date.now()
  const to = resolveActivityTimeBound(range.end, now) ?? new Date(now)
  const from = preset
    ? new Date(to.getTime() - preset.ms)
    : (resolveActivityTimeBound(range.start, now) ?? new Date(to.getTime() - 7 * 86_400_000))
  const ordered = from.getTime() <= to.getTime() ? from : new Date(to.getTime() - 7 * 86_400_000)
  return {
    from: ordered.toISOString(),
    to: to.toISOString(),
    ...(preset ? { preset: preset.key } : {}),
  }
}

/** Picker value → range (relative when a preset was chosen). */
export function activityTimeRangeFromPicker(
  value: { from: string, to: string, preset?: string } | null,
  fallback: ActivityTimeRange,
): ActivityTimeRange {
  if (!value)
    return fallback
  const preset = ACTIVITY_TIME_PRESETS.find(p => p.key === value.preset)
  if (preset)
    return { start: preset.start }
  return { start: value.from, end: value.to }
}

/** True when the range is open-ended ("…until now"), so live updates make sense. */
export function isOpenEndedTimeRange(range: ActivityTimeRange): boolean {
  return !range.end || range.end === 'now'
}

/** Allowance for clock skew between browser and server. */
const SKEW_MS = 60_000

/**
 * Whether a timestamp falls inside the range (with a minute of slack for
 * clock skew). Open-ended ranges have no upper bound, so live items always
 * fit. Activities without a timestamp are kept.
 */
export function inTimeRange(timestamp: string | undefined, range: ActivityTimeRange, now: number = Date.now()): boolean {
  if (!timestamp)
    return true
  const t = Date.parse(timestamp)
  if (Number.isNaN(t))
    return true
  const start = resolveActivityTimeBound(range.start, now)
  if (start && t < start.getTime() - SKEW_MS)
    return false
  if (range.end && range.end !== 'now') {
    const end = resolveActivityTimeBound(range.end, now)
    if (end && t > end.getTime() + SKEW_MS)
      return false
  }
  return true
}
