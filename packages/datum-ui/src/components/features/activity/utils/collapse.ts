/**
 * Collapse runs of repeated events into one row: consecutive activities
 * (newest first) by the same actor on the same resource (system changes
 * only, by default) within a time window, never crossing a calendar day.
 * The newest is the row; the rest sit behind "+N similar". Unless
 * `systemDetails`, all automation counts as one actor ("Datum"), as rows show it.
 */
import type { Activity } from '../types'
import type { ActorDisplayOptions } from './actor-kind'
import { actorGroupKey } from './actor-kind'
import { dayBucket, resourceKey } from './group'
import { activityIdentity } from './live'

export type ActivityCollapseMode = 'system' | 'all' | 'none'

export interface CollapsedActivityRow {
  /**
   * Stable identity of the run: the id of its OLDEST activity. A live arrival
   * that becomes the new head doesn't change it, so an expanded run stays
   * expanded.
   */
  key: string
  /** The newest activity of the run (what the row shows). */
  head: Activity
  /** Older activities folded under it, newest first. */
  rest: Activity[]
}

/** Default largest gap between neighbours in one run. */
export const COLLAPSE_WINDOW_MS = 15 * 60_000

function ms(a: Activity): number {
  const t = Date.parse(a.metadata?.creationTimestamp ?? '')
  return Number.isNaN(t) ? Number.NaN : t
}

function sameRun(prev: Activity, next: Activity, mode: ActivityCollapseMode, windowMs: number, display: ActorDisplayOptions): boolean {
  if (mode === 'system' && (prev.spec?.changeSource !== 'system' || next.spec?.changeSource !== 'system'))
    return false
  if (actorGroupKey(prev, display) !== actorGroupKey(next, display))
    return false
  if (resourceKey(prev.spec?.resource) !== resourceKey(next.spec?.resource))
    return false
  const a = ms(prev)
  const b = ms(next)
  if (Number.isNaN(a) || Number.isNaN(b) || Math.abs(a - b) > windowMs)
    return false
  return dayBucket(prev.metadata?.creationTimestamp).key === dayBucket(next.metadata?.creationTimestamp).key
}

/** Fold consecutive similar activities. `none` returns one row per activity. */
export function collapseRuns(
  activities: readonly Activity[],
  mode: ActivityCollapseMode,
  windowMs: number = COLLAPSE_WINDOW_MS,
  display: ActorDisplayOptions = {},
): CollapsedActivityRow[] {
  const rows: CollapsedActivityRow[] = []
  let last: Activity | undefined
  for (const activity of activities) {
    const current = rows.at(-1)
    if (mode !== 'none' && current && last && sameRun(last, activity, mode, windowMs, display)) {
      current.rest.push(activity)
      current.key = activityIdentity(activity) ?? ''
    }
    else {
      rows.push({ key: activityIdentity(activity) ?? '', head: activity, rest: [] })
    }
    last = activity
  }
  return rows
}

/**
 * The activities making up the first `limit` visible rows (after folding),
 * so `limit` means "rows shown" rather than "activities fetched".
 */
export function limitByRows(
  activities: readonly Activity[],
  mode: ActivityCollapseMode,
  limit: number | undefined,
  windowMs: number = COLLAPSE_WINDOW_MS,
  display: ActorDisplayOptions = {},
): Activity[] {
  if (limit === undefined)
    return [...activities]
  if (mode === 'none')
    return activities.slice(0, limit)
  return collapseRuns(activities, mode, windowMs, display)
    .slice(0, limit)
    .flatMap(row => [row.head, ...row.rest])
}
