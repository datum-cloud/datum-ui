'use client'

import type { ActivityScope } from '../../../activity/types'
import type { LogFilters, LogTimeRange } from '../../types'
import type { LogsSourceProps } from '../shared/source-props'
import type { SourceFacetsResult, SourceLinkResolver } from '../shared/types'
import type { EventColumnId } from './columns'
import type { EventFilterField } from './model'
import type { EventsClient, K8sEvent } from './types'
import { useEffect, useMemo, useRef } from 'react'
import { useActivityRequest } from '../../../activity/hooks/use-activity-request'
import { activityScopeKey } from '../../../activity/utils/scope'
import { inTimeRange } from '../../../activity/utils/time-range'
import { sourceErrorMessage, toLiveStatus } from '../shared/source-props'
import { logTimeRangeToApi } from '../shared/time'
import { useEntryCache } from '../shared/use-entry-cache'
import { usePagedSource } from '../shared/use-paged-source'
import { useSourceWatch } from '../shared/use-source-watch'
import { eventDetailRenderers, eventLogColumns } from './columns'
import {
  EVENT_FACET_PATHS,
  EVENT_FILTER_FIELDS,
  eventFacetsFromEvents,
  eventFacetsFromResult,
  eventIdentity,
  eventLastSeen,
  eventToLogEntry,
  matchEvent,
  planEventQuery,
} from './model'

export interface UseEventsLogsOptions {
  /** Transport. Create it once (module scope or `useMemo`). */
  client: EventsClient
  /** Whose events: a project, an organization, a user, or the platform. */
  scope: ActivityScope
  timeRange: LogTimeRange
  /** The explorer's facet selections (`type`, `reason`, `kind`, `namespace`, `source`). */
  filters?: LogFilters
  search?: string
  /** Stream new events while the range runs to now. Needs `client.watch`. */
  live?: boolean
  /** Events per request. Default 100 (the server allows up to 1000). */
  pageSize?: number
  /** Links the involved and related objects. Pass a stable function. */
  resolveLink?: SourceLinkResolver
  /** Show the event's JSON (collapsed) in the detail. Default false. */
  rawObject?: boolean
  /** Table columns, in order. Default all of `EVENT_COLUMN_IDS`. */
  columns?: readonly EventColumnId[]
  /** Sidebar facets, in order. Default all of `EVENT_FILTER_FIELDS`. */
  facets?: readonly EventFilterField[]
  /** Default true. */
  enabled?: boolean
}

const EVENT_LABELS = {
  search: 'Search events...',
  emptyTitle: 'No events in this time range',
  errorTitle: 'Couldn\'t load events',
  end: 'End of events',
  detailTitle: 'Event details',
}

/**
 * When filters or search run in the browser, keep fetching pages until this
 * many rows match, or `MAX_SCAN_PAGES` pages have been read for the query.
 */
const SCAN_TARGET_ROWS = 25
const MAX_SCAN_PAGES = 10

/**
 * Kubernetes events from the Activity API as props for `Logs.Root`.
 *
 * ```tsx
 * const client = createEventsHttpClient({ baseUrl: '/api/proxy' })
 *
 * function Events({ projectId }: { projectId: string }) {
 *   const view = useLogsUrlState({ defaultTimeRange: lastTwentyFourHours() })
 *   const events = useEventsLogs({ client, scope: { type: 'project', projectId }, ...view })
 *   return (
 *     <Logs.Root {...view} {...events}>
 *       <Logs.Explorer timeline={false} />
 *     </Logs.Root>
 *   )
 * }
 * ```
 *
 * Paging follows the query's continue token. Single-value filters are sent
 * as a field selector; the rest and the search are applied to loaded rows
 * (see `planEventQuery`). Live opens the events.k8s.io watch for open-ended
 * ranges and merges arrivals in by last-seen time, one row per event.
 */
export function useEventsLogs(options: UseEventsLogsOptions): LogsSourceProps {
  const {
    client,
    scope,
    timeRange,
    filters = {},
    search = '',
    live = false,
    pageSize = 100,
    resolveLink,
    rawObject = false,
    columns: columnIds,
    facets: facetFields = EVENT_FILTER_FIELDS,
    enabled = true,
  } = options

  const { startTime, endTime, openEnded } = logTimeRangeToApi(timeRange)
  // Keyed by content, so an inline filters object doesn't restart anything.
  const filtersKey = JSON.stringify(EVENT_FILTER_FIELDS.map(field => [field, Object.hasOwn(filters, field) ? filters[field] : []]))
  const ownFilters = useMemo<LogFilters>(() => Object.fromEntries(JSON.parse(filtersKey) as [string, string[]][]), [filtersKey])
  const plan = useMemo(() => planEventQuery(ownFilters, search), [ownFilters, search])
  const scopeKey = activityScopeKey(scope)
  const queryKey = enabled ? JSON.stringify([scopeKey, plan.fieldSelector ?? '', startTime, endTime, pageSize]) : null

  const request = { scope, startTime, endTime, fieldSelector: plan.fieldSelector, limit: pageSize }
  const paged = usePagedSource<K8sEvent>({
    queryKey,
    fetchPage: async (cursor, signal) => client.list({ ...request, continue: cursor }, { signal }),
  })

  // --- live ---------------------------------------------------------------------

  const range = useMemo(() => ({ start: startTime, end: endTime }), [startTime, endTime])
  const canWatch = !!client.watch && openEnded && scope.type !== 'user'
  const stream = useSourceWatch<K8sEvent>({
    enabled: enabled && live && canWatch && paged.pages > 0 && !paged.isStale,
    streamKey: JSON.stringify([queryKey, filtersKey, search]),
    watch: (req, opts) => client.watch!({ ...req, scope }, opts),
    fetchLatest: async signal => (await client.list(request, { signal })).items,
    accept: event => matchEvent(event, ownFilters, search) && inTimeRange(eventLastSeen(event), range),
    identity: eventIdentity,
  })

  // A first page landed: streamed events it already holds (at the same or a
  // later observation) can go; it is the source of truth for them now.
  const { prune } = stream
  const fetchedItems = paged.items
  useEffect(() => {
    const seen = new Map(fetchedItems.map(e => [eventIdentity(e), Date.parse(eventLastSeen(e) ?? '') || 0]))
    prune((event) => {
      const fetched = seen.get(eventIdentity(event))
      return fetched !== undefined && fetched >= (Date.parse(eventLastSeen(event) ?? '') || 0)
    })
  }, [fetchedItems, prune])

  // Too many streamed events: refetch page one, which then prunes them.
  const { refresh } = paged
  const overflowHandledRef = useRef(false)
  useEffect(() => {
    if (stream.overflowed && !overflowHandledRef.current) {
      overflowHandledRef.current = true
      refresh()
    }
    else if (!stream.overflowed) {
      overflowHandledRef.current = false
    }
  }, [stream.overflowed, refresh])

  // --- rows -----------------------------------------------------------------------

  const events = useMemo(() => {
    const byId = new Map<string, { event: K8sEvent, at: number, order: number }>()
    let order = 0
    for (const event of [...stream.items, ...paged.items]) {
      const id = eventIdentity(event) ?? `#${order}`
      const at = Date.parse(eventLastSeen(event) ?? '') || 0
      const known = byId.get(id)
      if (!known || at > known.at)
        byId.set(id, { event, at, order: known?.order ?? order })
      order++
    }
    return [...byId.entries()]
      .filter(([id, { event }]) => !stream.deleted.has(id)
        && (!plan.clientSide || matchEvent(event, plan.clientFilters, plan.search)))
      .map(([, row]) => row)
      .sort((a, b) => b.at - a.at || a.order - b.order)
      .map(row => row.event)
  }, [stream.items, stream.deleted, paged.items, plan])
  const toEntry = useEntryCache(eventToLogEntry)
  const entries = useMemo(() => events.map(toEntry), [events, toEntry])

  // Browser-side filtering can leave a page with few matches: read on.
  const { loadMore } = paged
  const scanning = plan.clientSide && events.length < SCAN_TARGET_ROWS && paged.hasMore
    && !paged.isFetching && !paged.loadMoreError && paged.pages < MAX_SCAN_PAGES
  useEffect(() => {
    if (scanning && !paged.isFetchingMore)
      loadMore()
  }, [scanning, paged.isFetchingMore, paged.pages, loadMore])

  // --- facets ---------------------------------------------------------------------

  const facetsKey = enabled && client.facets
    ? JSON.stringify([scopeKey, startTime, endTime, facetFields])
    : null
  const facetRequest = useActivityRequest<SourceFacetsResult>(
    facetsKey,
    signal => client.facets!({
      scope,
      fields: facetFields.map(field => EVENT_FACET_PATHS[field]),
      startTime,
      endTime,
      limit: 50,
    }, { signal }),
  )
  const facets = useMemo(() => {
    if (facetRequest.data)
      return eventFacetsFromResult(facetRequest.data, facetFields)
    if (!client.facets || facetRequest.error)
      return eventFacetsFromEvents(paged.items, facetFields)
    return []
  }, [facetRequest.data, facetRequest.error, client.facets, paged.items, facetFields])

  // --- presentation ---------------------------------------------------------------

  const columnsKey = (columnIds ?? []).join(',')
  const columns = useMemo(
    () => eventLogColumns({ resolveLink, columns: columnsKey ? columnsKey.split(',') as EventColumnId[] : undefined }),
    [resolveLink, columnsKey],
  )
  const renderers = useMemo(() => eventDetailRenderers({ resolveLink, rawObject }), [resolveLink, rawObject])

  return {
    entries,
    facets,
    isLoading: paged.isLoading || (entries.length === 0 && (scanning || (plan.clientSide && paged.isFetchingMore))),
    isFetching: paged.isFetching,
    error: sourceErrorMessage(paged.error, 'events'),
    hasMore: paged.hasMore,
    isFetchingMore: paged.isFetchingMore,
    loadMoreError: sourceErrorMessage(paged.loadMoreError, 'events'),
    onLoadMore: paged.loadMore,
    onRefresh: paged.refresh,
    columns,
    ...renderers,
    liveAvailable: canWatch && stream.status !== 'unavailable',
    liveStatus: live ? toLiveStatus(stream.status) : undefined,
    labels: EVENT_LABELS,
  }
}
