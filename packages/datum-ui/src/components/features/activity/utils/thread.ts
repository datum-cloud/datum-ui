/**
 * Threads: consecutive rows by the same actor through the same interface
 * read as one block. The actor is named once, in a header, and the events
 * sit beneath it:
 *
 *   (BO) Ben Ortiz via CLI
 *    │   Created ExportPolicy logs-to-grafana      39m
 *    │   Updated Secret tls-cert                   41m
 *
 * Threading runs on rows that are already folded (`collapseRuns`), so a
 * "+N similar" run is one row of its thread. Pass one day's rows at a time:
 * a thread never crosses a day header.
 */
import type { Activity } from '../types'
import type { ActorDisplayOptions } from './actor-kind'
import type { CollapsedActivityRow } from './collapse'
import { actorGroupKey } from './actor-kind'

export interface ActivityThread {
  /**
   * Stable identity: the key of its OLDEST row, so a live arrival joining
   * the top doesn't change it and an expanded thread stays expanded.
   */
  key: string
  /** The newest activity: who the thread is by, and through what. */
  head: Activity
  /** Newest first. A thread of one is an ordinary row. */
  rows: CollapsedActivityRow[]
}

/** Rows shown before "Show N more". */
export const THREAD_PREVIEW_ROWS = 4

/** The interface a row came through, for threading: nothing for unknown. */
function interfaceKey(activity: Activity): string {
  const type = activity.spec?.interface?.type
  return !type || type === 'unknown' ? '' : type
}

/**
 * Who a row is by, through what, and for whom. Automation is one actor
 * unless `systemDetails` (see `actorGroupKey`).
 */
export function threadKey(activity: Activity, options: ActorDisplayOptions = {}): string {
  const tenant = activity.spec?.tenant
  return JSON.stringify([actorGroupKey(activity, options), interfaceKey(activity), tenant?.type ?? '', tenant?.name ?? ''])
}

/** Group consecutive rows that share an actor, an interface and a tenant. */
export function threadRows(rows: readonly CollapsedActivityRow[], options: ActorDisplayOptions = {}): ActivityThread[] {
  const threads: ActivityThread[] = []
  let lastKey: string | undefined
  for (const row of rows) {
    const key = threadKey(row.head, options)
    const current = threads.at(-1)
    if (current && key === lastKey) {
      current.rows.push(row)
      current.key = row.key
    }
    else {
      threads.push({ key: row.key, head: row.head, rows: [row] })
    }
    lastKey = key
  }
  return threads
}

/** Whether the activities belong to more than one tenant (then a thread names its own). */
export function spansTenants(activities: readonly Activity[]): boolean {
  let first: string | undefined
  for (const activity of activities) {
    const tenant = activity.spec?.tenant
    if (!tenant?.name)
      continue
    const key = `${tenant.type}/${tenant.name}`
    if (first === undefined)
      first = key
    else if (key !== first)
      return true
  }
  return false
}
