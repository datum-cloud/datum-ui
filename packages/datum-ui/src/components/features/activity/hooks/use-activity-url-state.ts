'use client'

import type { ActivityFilters, ActivityTimeRange } from '../types'
import type { ActivityUrlState, ActivityUrlStateOptions } from '../utils/url-state'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { DEFAULT_ACTIVITY_FILTERS } from '../utils/filters'
import { activityUrlStateKey, parseActivityUrlState, writeActivityUrlState } from '../utils/url-state'

type SearchParamsUpdate = (prev: URLSearchParams) => URLSearchParams

/**
 * Updates the query string. Shaped like React Router's `setSearchParams`, so
 * `useSearchParams()` from `react-router` plugs straight in.
 */
export type SetActivitySearchParams = (update: SearchParamsUpdate, options?: { replace?: boolean }) => void

export interface UseActivityUrlStateOptions extends ActivityUrlStateOptions {
  /**
   * Current query string, from the app's router. Pass it together with
   * `setSearchParams` whenever a client router owns the URL (React Router,
   * TanStack Router): writing `window.history` behind its back leaves the
   * router's location stale, and its next navigation can drop these params.
   * Leave both out only for plain pages or Next.js App Router, which follows
   * History API calls itself.
   */
  searchParams?: URLSearchParams
  setSearchParams?: SetActivitySearchParams
  /**
   * `replace` (default) rewrites the current history entry, so the back button
   * leaves the page instead of stepping through every filter click. `push`
   * adds an entry per change.
   */
  history?: 'replace' | 'push'
}

/** A new value, or a function of the current one (like `setState`). */
export type ActivityFiltersUpdate = ActivityFilters | ((current: ActivityFilters) => ActivityFilters)

/** Values and change handlers for a feed's URL-backed state. */
export interface ActivityUrlStateProps extends ActivityUrlState {
  onFiltersChange: (filters: ActivityFiltersUpdate) => void
  onTimeRangeChange: (range: ActivityTimeRange) => void
  onGroupByResourceChange: (value: boolean) => void
  onSelectedNameChange: (name: string | null) => void
}

// --- window.history adapter -------------------------------------------------

/** pushState/replaceState don't fire `popstate`, so writes announce themselves. */
const LOCATION_CHANGE_EVENT = 'datum-ui:activity-url-change'

function subscribeToLocation(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(LOCATION_CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(LOCATION_CHANGE_EVENT, onChange)
  }
}

const getLocationSearch = () => window.location.search
const getServerSearch = () => ''

const setWindowSearchParams: SetActivitySearchParams = (update, options) => {
  const next = update(new URLSearchParams(window.location.search)).toString()
  const url = `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`
  if (options?.replace === false)
    window.history.pushState(window.history.state, '', url)
  else
    window.history.replaceState(window.history.state, '', url)
  window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT))
}

// --- hook --------------------------------------------------------------------

/**
 * Keep a feed's filters, time range, grouping and open detail in the address
 * bar, so a refresh or a shared link reopens the same view.
 *
 * ```tsx
 * const view = useActivityUrlState()
 * const feed = useActivityFeed({ client, scope, filters: view.filters, timeRange: view.timeRange })
 * ```
 *
 * With React Router, hand it the router's search params instead:
 *
 * ```tsx
 * const [searchParams, setSearchParams] = useSearchParams()
 * const view = useActivityUrlState({ searchParams, setSearchParams })
 * ```
 */
export function useActivityUrlState(options: UseActivityUrlStateOptions = {}): ActivityUrlStateProps {
  const {
    searchParams,
    setSearchParams,
    prefix = '',
    defaultFilters = DEFAULT_ACTIVITY_FILTERS,
    defaultTimeRange,
    defaultGroupByResource,
    history = 'replace',
  } = options

  const locationSearch = useSyncExternalStore(subscribeToLocation, getLocationSearch, getServerSearch)
  const write = setSearchParams ?? setWindowSearchParams
  const replace = history !== 'push'

  // Hosts often pass defaults inline, so depend on their content rather than
  // their identity.
  const defaultsKey = JSON.stringify([defaultFilters ?? null, defaultTimeRange ?? null, defaultGroupByResource ?? null])
  const urlOptions = useMemo<ActivityUrlStateOptions>(() => {
    const [filters, timeRange, group] = JSON.parse(defaultsKey) as [ActivityFilters | null, ActivityTimeRange | null, boolean | null]
    return {
      prefix,
      defaultFilters: filters ?? undefined,
      defaultTimeRange: timeRange ?? undefined,
      defaultGroupByResource: group ?? undefined,
    }
  }, [prefix, defaultsKey])

  // Parse only this feed's params, so an unrelated param changing doesn't
  // hand the host new filter objects.
  const ownQuery = activityUrlStateKey(searchParams ?? locationSearch, { prefix })
  const state = useMemo(() => parseActivityUrlState(ownQuery, urlOptions), [ownQuery, urlOptions])

  const update = useCallback((patch: (current: ActivityUrlState) => Partial<ActivityUrlState>) => {
    write(prev => writeActivityUrlState(prev, patch(parseActivityUrlState(prev, urlOptions)), urlOptions), { replace })
  }, [write, urlOptions, replace])

  const onFiltersChange = useCallback((next: ActivityFiltersUpdate) => update(current => ({
    filters: typeof next === 'function' ? next(current.filters) : next,
  })), [update])
  const onTimeRangeChange = useCallback((timeRange: ActivityTimeRange) => update(() => ({ timeRange })), [update])
  const onGroupByResourceChange = useCallback((groupByResource: boolean) => update(() => ({ groupByResource })), [update])
  const onSelectedNameChange = useCallback((selectedName: string | null) => update(() => ({ selectedName })), [update])

  return useMemo(() => ({
    ...state,
    onFiltersChange,
    onTimeRangeChange,
    onGroupByResourceChange,
    onSelectedNameChange,
  }), [state, onFiltersChange, onTimeRangeChange, onGroupByResourceChange, onSelectedNameChange])
}
