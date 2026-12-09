import type { Activity, ActivityClient, ActivityScope } from '../types'
import { celString } from '../utils/cel'
import { ActivityApiError, activityErrorStatus } from './errors'

/** 30-day windows (the server's default max-query-window), newest first. */
export const ACTIVITY_LOOKUP_WINDOWS: readonly (readonly [string, string])[] = [
  ['now-30d', 'now'],
  ['now-60d', 'now-30d'],
  ['now-90d', 'now-60d'],
]

/**
 * One activity by name, e.g. for a shared link to a detail that isn't in the
 * loaded pages. Resolves to undefined when not found.
 *
 * Activity storage only implements List/Watch, so this searches with an
 * ActivityQuery on `metadata.name`. The server caps a query's window
 * (max-query-window, 30 days by default), so it steps back in 30-day windows
 * and stops at the first hit.
 */
export async function findActivityByName(
  client: ActivityClient,
  scope: ActivityScope,
  name: string,
  options: { signal: AbortSignal },
): Promise<Activity | undefined> {
  for (const [startTime, endTime] of ACTIVITY_LOOKUP_WINDOWS) {
    let items: Activity[]
    try {
      const page = await client.list(
        { scope, startTime, endTime, limit: 1, filter: `metadata.name == ${celString(name)}` },
        options,
      )
      items = page.items
    }
    catch (err) {
      if (activityErrorStatus(err) === 400 && err instanceof Error && /window|range|exceed/i.test(err.message)) {
        // The server's max-query-window is smaller than the 30-day step: a
        // deployment config issue, not a missing activity.
        throw new ActivityApiError(400, `Activity lookup window exceeds the server's max-query-window: ${err.message}`)
      }
      throw err
    }
    if (items[0])
      return items[0]
  }
  return undefined
}
