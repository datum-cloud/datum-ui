import type { SourceHttpClientOptions } from '../shared/http'
import type { SourceFacetsResult } from '../shared/types'
import type { SourceWatchEvent } from '../shared/use-source-watch'
import type { EventFacetQuery, EventQuery, EventsClient, K8sEvent } from './types'
import { readActivityWatchStream } from '../../../activity/client/http-client'
import { ACTIVITY_API_PATH, createSourceTransport } from '../shared/http'

export type EventsHttpClientOptions = SourceHttpClientOptions

/** The events.k8s.io watch, served by the Activity API server at each scope's control plane. */
export const EVENTS_WATCH_PATH = '/apis/events.k8s.io/v1/events'

/**
 * An `EventsClient` over HTTP: `eventqueries` (list, up to 60 days back),
 * `eventfacetqueries` (facets) and `GET /apis/events.k8s.io/v1/events?watch=true`
 * streamed as newline-delimited JSON. Each is appended to the scope's
 * control-plane path (`activityScopePath`).
 *
 * ```ts
 * const client = createEventsHttpClient({ baseUrl: '/api/proxy' })
 * ```
 *
 * The watch is opened without a field selector: every streamed event is
 * checked against the filters in the browser, with the same rules as the
 * query.
 */
export function createEventsHttpClient(options: EventsHttpClientOptions): EventsClient {
  const transport = createSourceTransport(options)

  return {
    async list(request, { signal }) {
      const body: EventQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'EventQuery',
        spec: {
          startTime: request.startTime,
          endTime: request.endTime,
          limit: request.limit,
          ...(request.fieldSelector ? { fieldSelector: request.fieldSelector } : {}),
          ...(request.continue ? { continue: request.continue } : {}),
        },
      }
      const result = await transport.post<EventQuery>(request.scope, `${ACTIVITY_API_PATH}/eventqueries`, body, signal)
      return {
        items: (result.status?.results ?? []).map(record => record.event).filter(Boolean),
        continue: result.status?.continue || undefined,
      }
    },

    async facets(request, { signal }) {
      const body: EventFacetQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'EventFacetQuery',
        spec: {
          timeRange: { start: request.startTime, end: request.endTime },
          facets: request.fields.map(field => ({ field, ...(request.limit ? { limit: request.limit } : {}) })),
        },
      }
      const result = await transport.post<EventFacetQuery>(request.scope, `${ACTIVITY_API_PATH}/eventfacetqueries`, body, signal)
      const out: SourceFacetsResult = {}
      for (const facet of result.status?.facets ?? [])
        out[facet.field] = facet.values ?? []
      return out
    },

    async* watch(request, { signal }) {
      const params = new URLSearchParams({ watch: 'true' })
      if (request.resourceVersion)
        params.set('resourceVersion', request.resourceVersion)
      const res = await transport.get(request.scope, `${EVENTS_WATCH_PATH}?${params.toString()}`, signal)
      request.onOpen?.()
      if (!res.body)
        throw new Error('Watch response has no body')
      yield* readActivityWatchStream(res.body) as unknown as AsyncGenerator<SourceWatchEvent<K8sEvent>>
    },
  }
}
