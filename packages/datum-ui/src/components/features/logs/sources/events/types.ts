/**
 * Kubernetes events as the Activity API serves them: `EventQuery` results
 * (`EventRecord`, the events.k8s.io/v1 Event under `.event`), the
 * events.k8s.io/v1 watch, and `EventFacetQuery`. Mirrors
 * pkg/apis/activity/v1alpha1/types_eventquery.go, types_eventfacetquery.go
 * and types_eventrecord.go in milo-os/activity.
 */
import type { ActivityScope } from '../../../activity/types'
import type { SourceFacetsResult, SourceRequestOptions } from '../shared/types'
import type { SourceWatchEvent, SourceWatchRequest } from '../shared/use-source-watch'

export type K8sEventType = 'Normal' | 'Warning'

export interface K8sObjectReference {
  apiVersion?: string
  kind?: string
  namespace?: string
  name?: string
  uid?: string
  resourceVersion?: string
  fieldPath?: string
}

/** An events.k8s.io/v1 Event. */
export interface K8sEvent {
  apiVersion?: string
  kind?: string
  metadata: {
    name?: string
    namespace?: string
    uid?: string
    resourceVersion?: string
    creationTimestamp?: string
    annotations?: Record<string, string>
  }
  /** The object this event is about. */
  regarding?: K8sObjectReference
  /** An optional second object. */
  related?: K8sObjectReference
  reason?: string
  /** The message. */
  note?: string
  type?: K8sEventType | (string & {})
  /** When the event was first observed. */
  eventTime?: string
  action?: string
  reportingController?: string
  reportingInstance?: string
  series?: { count?: number, lastObservedTime?: string }
  deprecatedSource?: { component?: string, host?: string }
  deprecatedFirstTimestamp?: string
  deprecatedLastTimestamp?: string
  deprecatedCount?: number
}

/** An `EventQuery` result: the event under `.event`. */
export interface EventRecord {
  apiVersion?: string
  kind?: string
  metadata?: K8sEvent['metadata']
  event: K8sEvent
}

export interface EventQuerySpec {
  startTime: string
  endTime: string
  namespace?: string
  /** `field=value` / `field!=value`, comma-separated, all ANDed. */
  fieldSelector?: string
  limit?: number
  continue?: string
}

export interface EventQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'EventQuery'
  spec: EventQuerySpec
  status?: {
    results?: EventRecord[]
    continue?: string
    effectiveStartTime?: string
    effectiveEndTime?: string
  }
}

export interface EventFacetQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'EventFacetQuery'
  spec: {
    timeRange?: { start?: string, end?: string }
    facets: { field: string, limit?: number }[]
  }
  status?: { facets?: { field: string, values?: { value: string, count: number }[] }[] }
}

/** One page of events, newest (by last seen) first. */
export interface EventsListRequest {
  scope: ActivityScope
  /** Relative (`now-24h`) or RFC3339. */
  startTime: string
  /** `now` or RFC3339. */
  endTime: string
  /** Field selector, already built (see `buildEventFieldSelector`). */
  fieldSelector?: string
  limit: number
  continue?: string
}

export interface EventsListResult {
  items: K8sEvent[]
  continue?: string
}

export interface EventsWatchRequest extends SourceWatchRequest {
  scope: ActivityScope
}

export interface EventsFacetsRequest {
  scope: ActivityScope
  /** Field paths, e.g. `regarding.kind` (`EVENT_FACET_PATHS`). */
  fields: string[]
  startTime: string
  endTime: string
  /** Most values per field (the server caps it at 100). */
  limit?: number
}

/**
 * How events are fetched. `createEventsHttpClient` implements it over HTTP;
 * hosts with their own transport (or tests) implement it directly. Errors
 * with a numeric `status` (like `ActivityApiError`) are HTTP errors: 4xx are
 * not retried, and 401/403 turn live off.
 */
export interface EventsClient {
  list: (request: EventsListRequest, options: SourceRequestOptions) => Promise<EventsListResult>
  /** Stream new events. Without it there is no Live toggle. */
  watch?: (request: EventsWatchRequest, options: SourceRequestOptions) => AsyncIterable<SourceWatchEvent<K8sEvent>>
  /** Distinct values for the filter sidebar. Without it the options come from the loaded rows. */
  facets?: (request: EventsFacetsRequest, options: SourceRequestOptions) => Promise<SourceFacetsResult>
}
