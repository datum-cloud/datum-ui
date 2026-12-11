'use client'

import type { Activity, ActivityClient, ActivityScope } from '../types'
import { findActivityByName } from '../client/find-by-name'
import { activityScopeKey } from '../utils/scope'
import { useActivityRequest } from './use-activity-request'

export interface UseActivityByNameOptions {
  client: ActivityClient
  scope: ActivityScope
  /** Nothing is fetched while undefined. */
  name: string | undefined | null
  enabled?: boolean
}

export interface ActivityByNameState {
  /** The activity; `null` when not found in the last 90 days; undefined while loading. */
  activity: Activity | null | undefined
  isLoading: boolean
  error: Error | null
  refresh: () => void
}

/**
 * One activity by name, for an open detail (e.g. from a shared
 * `?activity=` link) that isn't in the loaded pages. Look in the feed's
 * `activities` first and only enable this when it isn't there.
 */
export function useActivityByName(options: UseActivityByNameOptions): ActivityByNameState {
  const { client, scope, name, enabled = true } = options
  const key = enabled && name ? JSON.stringify([activityScopeKey(scope), name]) : null
  const result = useActivityRequest<Activity | null>(
    key,
    async signal => (await findActivityByName(client, scope, name!, { signal })) ?? null,
    1,
  )
  return { activity: result.data, isLoading: result.isLoading, error: result.error, refresh: result.refresh }
}
