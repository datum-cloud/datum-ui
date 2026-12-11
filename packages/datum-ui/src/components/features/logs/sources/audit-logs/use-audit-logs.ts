'use client'

import type { ActivityScope } from '../../../activity/types'
import type { LogFilters, LogTimeRange } from '../../types'
import type { LogsSourceProps } from '../shared/source-props'
import type { SourceFacetsResult, SourceLinkResolver } from '../shared/types'
import type { AuditLogColumnId } from './columns'
import type { AuditLogFilterField } from './model'
import type { AuditEvent, AuditLogsClient } from './types'
import { useMemo } from 'react'
import { useActivityRequest } from '../../../activity/hooks/use-activity-request'
import { activityScopeKey } from '../../../activity/utils/scope'
import { sourceErrorMessage } from '../shared/source-props'
import { logTimeRangeToApi } from '../shared/time'
import { useEntryCache } from '../shared/use-entry-cache'
import { usePagedSource } from '../shared/use-paged-source'
import { auditLogColumns, auditLogDetailRenderers } from './columns'
import {
  AUDIT_LOG_FACET_PATHS,
  AUDIT_LOG_FILTER_FIELDS,
  auditEventToLogEntry,
  auditLogFacetsFromEvents,
  auditLogFacetsFromResult,
  buildAuditLogCel,
} from './model'

export interface UseAuditLogsOptions {
  /** Transport. Create it once (module scope or `useMemo`). */
  client: AuditLogsClient
  /** Whose audit logs: a project, an organization, a user, or the platform. */
  scope: ActivityScope
  timeRange: LogTimeRange
  /** The explorer's facet selections (`verb`, `status`, `resource`, `api_group`, `namespace`, `user`). */
  filters?: LogFilters
  /** Substring of the object name, namespace, resource or username, or an exact audit ID. */
  search?: string
  /** The reader's free-form CEL (`AuditLogs.CelFilter`), ANDed in when it is well formed. */
  cel?: string
  /** The host's fixed CEL, ANDed with everything, facets included. */
  extra?: string
  /** Events per request. Default 100 (the server allows up to 1000). */
  pageSize?: number
  /** Links the object a request touched. Pass a stable function. */
  resolveLink?: SourceLinkResolver
  /** Request and response bodies in the detail, collapsed. Default true. */
  payloads?: boolean
  /** The whole audit event as JSON (collapsed) in the detail. Default false. */
  rawObject?: boolean
  /** Table columns, in order. Default all of `AUDIT_LOG_COLUMN_IDS`. */
  columns?: readonly AuditLogColumnId[]
  /** Sidebar facets, in order. Default all of `AUDIT_LOG_FILTER_FIELDS`. */
  facets?: readonly AuditLogFilterField[]
  /** Default true. */
  enabled?: boolean
}

const AUDIT_LABELS = {
  search: 'Search name, namespace, user or audit ID...',
  emptyTitle: 'No audit events in this time range',
  errorTitle: 'Couldn\'t load audit logs',
  end: 'End of audit logs',
  detailTitle: 'Audit event details',
}

/**
 * Audit logs from the Activity API as props for `Logs.Root`.
 *
 * ```tsx
 * const client = createAuditLogsHttpClient({ baseUrl: '/api/proxy' })
 *
 * function AuditLogsPage() {
 *   const view = useAuditLogsUrlState()
 *   const audit = useAuditLogs({ client, scope: { type: 'platform' }, ...view })
 *   return (
 *     <Logs.Root {...view} {...audit}>
 *       <Logs.Explorer timeline={false} toolbar={<AuditLogs.CelFilter value={view.cel} onChange={view.onCelChange} />} />
 *     </Logs.Root>
 *   )
 * }
 * ```
 *
 * Every filter, the search and the CEL are applied by the server
 * (`buildAuditLogCel`), and paging follows the query's continue token.
 * Audit logs can't be watched, so the Live toggle is hidden.
 */
export function useAuditLogs(options: UseAuditLogsOptions): LogsSourceProps {
  const {
    client,
    scope,
    timeRange,
    filters = {},
    search = '',
    cel,
    extra,
    pageSize = 100,
    resolveLink,
    payloads = true,
    rawObject = false,
    columns: columnIds,
    facets: facetFields = AUDIT_LOG_FILTER_FIELDS,
    enabled = true,
  } = options

  const { startTime, endTime } = logTimeRangeToApi(timeRange)
  const filter = buildAuditLogCel({ filters, search, extra, cel })
  const scopeKey = activityScopeKey(scope)
  const queryKey = enabled ? JSON.stringify([scopeKey, filter ?? '', startTime, endTime, pageSize]) : null

  const paged = usePagedSource<AuditEvent>({
    queryKey,
    fetchPage: async (cursor, signal) => client.list({ scope, startTime, endTime, filter, limit: pageSize, continue: cursor }, { signal }),
  })
  const toEntry = useEntryCache(auditEventToLogEntry)
  const entries = useMemo(() => paged.items.map(toEntry), [paged.items, toEntry])

  const facetFilter = extra?.trim() ? `(${extra.trim()})` : undefined
  const facetsKey = enabled && client.facets
    ? JSON.stringify([scopeKey, startTime, endTime, facetFilter ?? '', facetFields])
    : null
  const facetRequest = useActivityRequest<SourceFacetsResult>(
    facetsKey,
    signal => client.facets!({
      scope,
      fields: [...new Set(facetFields.map(field => AUDIT_LOG_FACET_PATHS[field]))],
      filter: facetFilter,
      startTime,
      endTime,
      limit: 50,
    }, { signal }),
  )
  const facets = useMemo(() => {
    if (facetRequest.data)
      return auditLogFacetsFromResult(facetRequest.data, facetFields)
    if (!client.facets || facetRequest.error)
      return auditLogFacetsFromEvents(paged.items, facetFields)
    return []
  }, [facetRequest.data, facetRequest.error, client.facets, paged.items, facetFields])

  const columnsKey = (columnIds ?? []).join(',')
  const columns = useMemo(
    () => auditLogColumns({ resolveLink, columns: columnsKey ? columnsKey.split(',') as AuditLogColumnId[] : undefined }),
    [resolveLink, columnsKey],
  )
  const renderers = useMemo(
    () => auditLogDetailRenderers({ resolveLink, payloads, rawObject }),
    [resolveLink, payloads, rawObject],
  )

  return {
    entries,
    facets,
    isLoading: paged.isLoading,
    isFetching: paged.isFetching,
    error: sourceErrorMessage(paged.error, 'audit logs'),
    hasMore: paged.hasMore,
    isFetchingMore: paged.isFetchingMore,
    loadMoreError: sourceErrorMessage(paged.loadMoreError, 'audit logs'),
    onLoadMore: paged.loadMore,
    onRefresh: paged.refresh,
    columns,
    ...renderers,
    liveAvailable: false,
    liveStatus: undefined,
    labels: AUDIT_LABELS,
  }
}
