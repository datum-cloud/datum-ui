import type { SourceHttpClientOptions } from '../shared/http'
import type { SourceFacetsResult } from '../shared/types'
import type { AuditLogFacetsQuery, AuditLogQuery, AuditLogsClient } from './types'
import { ACTIVITY_API_PATH, createSourceTransport } from '../shared/http'

export type AuditLogsHttpClientOptions = SourceHttpClientOptions

/**
 * An `AuditLogsClient` over HTTP: `auditlogqueries` (list) and
 * `auditlogfacetsqueries` (facets), each appended to the scope's
 * control-plane path (`activityScopePath`).
 *
 * ```ts
 * const client = createAuditLogsHttpClient({ baseUrl: '/api/proxy' })
 * ```
 */
export function createAuditLogsHttpClient(options: AuditLogsHttpClientOptions): AuditLogsClient {
  const transport = createSourceTransport(options)

  return {
    async list(request, { signal }) {
      const body: AuditLogQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'AuditLogQuery',
        spec: {
          startTime: request.startTime,
          endTime: request.endTime,
          limit: request.limit,
          ...(request.filter ? { filter: request.filter } : {}),
          ...(request.continue ? { continue: request.continue } : {}),
        },
      }
      const result = await transport.post<AuditLogQuery>(request.scope, `${ACTIVITY_API_PATH}/auditlogqueries`, body, signal)
      return {
        items: result.status?.results ?? [],
        continue: result.status?.continue || undefined,
      }
    },

    async facets(request, { signal }) {
      const body: AuditLogFacetsQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'AuditLogFacetsQuery',
        spec: {
          timeRange: { start: request.startTime, end: request.endTime },
          ...(request.filter ? { filter: request.filter } : {}),
          facets: request.fields.map(field => ({ field, ...(request.limit ? { limit: request.limit } : {}) })),
        },
      }
      const result = await transport.post<AuditLogFacetsQuery>(request.scope, `${ACTIVITY_API_PATH}/auditlogfacetsqueries`, body, signal)
      const out: SourceFacetsResult = {}
      for (const facet of result.status?.facets ?? [])
        out[facet.field] = facet.values ?? []
      return out
    },
  }
}
