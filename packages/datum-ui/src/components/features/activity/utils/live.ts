/**
 * Pure pieces of live updates. `useActivityFeed` wires them together; they are
 * exported for hosts that run their own fetching.
 *
 * Why the merge works this way:
 * - The watch stream is in publish order, not event-time order. An activity's
 *   creationTimestamp is its source time (audit requestReceivedTimestamp /
 *   event time), so anything the processor (re)publishes late (consumer
 *   replay, retries, catch-up) arrives live with an old timestamp. Such an
 *   item is inserted in its time position when it falls inside the loaded
 *   window, and left to paging when it's older; the feed filters the merged
 *   list by its time range as well.
 * - Streamed items are kept beside the fetched pages, never written into them,
 *   so a refetch that doesn't have them yet (they haven't reached ClickHouse)
 *   can't drop them.
 */
import type { Activity } from '../types'

/** Stable identity of an activity for de-duplication: uid, else name. */
export function activityIdentity(activity: Activity): string | undefined {
  return activity.metadata?.uid || activity.metadata?.name || undefined
}

/** Milliseconds since epoch of an activity's creationTimestamp; -Infinity when missing. */
export function activityTime(activity: Activity): number {
  const t = Date.parse(activity.metadata?.creationTimestamp ?? '')
  return Number.isNaN(t) ? -Infinity : t
}

/** Flatten pages into one list, de-duplicated by identity, keeping first-seen order. */
export function flattenActivityPages(pages: readonly { items: readonly Activity[] }[]): Activity[] {
  const seen = new Set<string>()
  const out: Activity[] = []
  for (const page of pages) {
    for (const item of page.items) {
      const id = activityIdentity(item)
      if (id && seen.has(id))
        continue
      if (id)
        seen.add(id)
      out.push(item)
    }
  }
  return out
}

/**
 * Fetched items plus streamed items not already in them, minus deleted ones,
 * newest first: each streamed item lands in its time position (a late item
 * goes between the fetched rows it falls between). Fetched order is kept;
 * on equal timestamps the streamed item goes first. Which streamed items to
 * keep at all (late ones outside the loaded window are dropped) is decided
 * when they arrive (`createActivityLiveStore().add`).
 */
export function mergeStreamed(
  fetched: readonly Activity[],
  streamed: readonly Activity[],
  deleted: ReadonlySet<string> = new Set(),
): Activity[] {
  if (streamed.length === 0 && deleted.size === 0)
    return fetched as Activity[]
  const ids = new Set(fetched.map(activityIdentity))
  const extra = streamed
    .filter(a => !ids.has(activityIdentity(a)))
    .sort((a, b) => activityTime(b) - activityTime(a))
  // Merge two newest-first lists.
  const out: Activity[] = []
  let i = 0
  let j = 0
  while (i < extra.length || j < fetched.length) {
    if (j >= fetched.length || (i < extra.length && activityTime(extra[i]!) >= activityTime(fetched[j]!)))
      out.push(extra[i++]!)
    else
      out.push(fetched[j++]!)
  }
  return deleted.size ? out.filter(a => !deleted.has(activityIdentity(a) ?? '')) : out
}

/**
 * Fetches the first page and hands it to `add`, unless the stream was torn
 * down meanwhile: a response that lands after a filter/range change must not
 * leak the old query's items into the new query's stream buffer.
 */
export async function runGapFill(
  fetchLatest: (signal: AbortSignal) => Promise<Activity[]>,
  signal: AbortSignal,
  add: (items: Activity[]) => void,
): Promise<void> {
  try {
    const items = await fetchLatest(signal)
    if (!signal.aborted)
      add(items)
  }
  catch {
    // Best effort: the next reconnect or refetch catches up.
  }
}

/** Number of held ids still present in the list (DELETED and refetches remove some). */
export function presentHeld(held: ReadonlySet<string>, listIds: ReadonlySet<string>): number {
  let n = 0
  for (const id of held) {
    if (listIds.has(id))
      n++
  }
  return n
}

/** "1 new activity", "3 new activities". */
export function newActivitiesLabel(count: number): string {
  return `${count} new ${count === 1 ? 'activity' : 'activities'}`
}

/** At most one live-region announcement per this interval; the rest coalesce. */
export const ANNOUNCE_INTERVAL_MS = 10_000

/**
 * Coalesces screen-reader announcements: the first goes out at once, later
 * ones within the interval are summed into one ("12 new activities") at the
 * end of it.
 */
export function createAnnouncer(
  emit: (text: string) => void,
  now: () => number = Date.now,
  interval = ANNOUNCE_INTERVAL_MS,
) {
  let last = -Infinity
  let pendingCount = 0
  let pendingSuffix = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    timer = undefined
    if (pendingCount === 0)
      return
    last = now()
    emit(`${newActivitiesLabel(pendingCount)}${pendingSuffix}`)
    pendingCount = 0
  }
  return {
    announce(count: number, suffix = '') {
      pendingCount += count
      pendingSuffix = suffix
      const wait = last + interval - now()
      if (wait <= 0)
        flush()
      else if (!timer)
        timer = setTimeout(flush, wait)
    },
    dispose() {
      if (timer)
        clearTimeout(timer)
      timer = undefined
    },
  }
}
