'use client'

import type {
  ActivityClient,
  ActivityFacetsResult,
  ActivityFilters,
  ActivityResourceFilter,
  ActivityScope,
  ActivityTimeRange,
} from '../types'
import { buildActivityCel } from '../utils/filters'
import { activityScopeKey } from '../utils/scope'
import { DEFAULT_ACTIVITY_TIME_RANGE } from '../utils/time-range'
import { useActivityRequest } from './use-activity-request'

export interface UseActivityFacetsOptions {
  client: ActivityClient
  scope: ActivityScope
  /** Field paths, e.g. `ACTIVITY_FACET_PATHS.kind`. Nothing is fetched when empty. */
  fields: readonly string[]
  resource?: ActivityResourceFilter
  /**
   * The feed's fixed filters only, not the user's own selections, so options
   * don't vanish as they're picked.
   */
  lockedFilters?: ActivityFilters
  /** Extra raw CEL, ANDed. */
  extra?: string
  timeRange?: ActivityTimeRange
  /** Most values per field. Default 50. */
  limit?: number
  enabled?: boolean
  /** Retries for transient failures. Default 2. */
  retry?: number
}

export interface ActivityFacetsState {
  /** Values with counts per field path; undefined until loaded, or when the client has no `facets`. */
  facets: ActivityFacetsResult | undefined
  isLoading: boolean
  isFetching: boolean
  error: Error | null
  refresh: () => void
}

/**
 * Distinct values for filter options (kinds, actors, interfaces), within the
 * feed's fixed scope and time range. Requires `client.facets`.
 *
 * Fields newer than some deployed backends (`spec.interface.type`) can fail
 * the whole request; ask for those in a separate call and hide that filter if
 * it errors.
 */
export function useActivityFacets(options: UseActivityFacetsOptions): ActivityFacetsState {
  const { client, scope, fields, resource, lockedFilters, extra, limit = 50, enabled = true, retry } = options
  const timeRange = options.timeRange ?? DEFAULT_ACTIVITY_TIME_RANGE
  const cel = buildActivityCel({ resource, filters: lockedFilters, extra })
  const startTime = timeRange.start
  const endTime = timeRange.end || 'now'
  const key = enabled && client.facets && fields.length > 0
    ? JSON.stringify([activityScopeKey(scope), fields, cel ?? '', startTime, endTime, limit])
    : null

  const result = useActivityRequest<ActivityFacetsResult>(
    key,
    signal => client.facets!(
      { scope, fields: [...fields], filter: cel, startTime, endTime, limit },
      { signal },
    ),
    retry,
  )
  return {
    facets: result.data,
    isLoading: result.isLoading,
    isFetching: result.isFetching,
    error: result.error,
    refresh: result.refresh,
  }
}
