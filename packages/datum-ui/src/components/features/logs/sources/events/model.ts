/**
 * Events as `LogEntry` rows, and the explorer's filters as an `EventQuery`.
 *
 * `EventQuery` filters with a Kubernetes field selector: `field=value` and
 * `field!=value` terms joined by commas, all ANDed, with no OR and no
 * escaping. So a filter is sent to the server only when it can be said
 * exactly: one value for the field, with no `,` `=` or `!` in it. A field
 * with two or more values (Warning or Normal; reason A or B), and the search
 * text (EventQuery has no full-text search), are applied to the loaded rows
 * instead, with `matchEvent`, the same check streamed events go through.
 */
import type { LogEntry, LogFacet, LogFilters } from '../../types'
import type { SourceFacetsResult } from '../shared/types'
import type { K8sEvent, K8sObjectReference } from './types'
import { isoToNs } from '../shared/time'

/** Filter names (`LogFilters` keys and URL `filter=` names) and what they read. */
export const EVENT_FILTER_FIELDS = ['type', 'reason', 'kind', 'namespace', 'source'] as const
export type EventFilterField = (typeof EVENT_FILTER_FIELDS)[number]

export const EVENT_FILTER_LABELS: Record<EventFilterField, string> = {
  type: 'Type',
  reason: 'Reason',
  kind: 'Kind',
  namespace: 'Namespace',
  source: 'Source',
}

/** Field selector path per filter (`internal/storage/events_fields.go`). */
const SELECTOR_PATHS: Record<EventFilterField, string> = {
  type: 'type',
  reason: 'reason',
  kind: 'regarding.kind',
  namespace: 'regarding.namespace',
  source: 'source.component',
}

/** `EventFacetQuery` field per filter. */
export const EVENT_FACET_PATHS: Record<EventFilterField, string> = {
  type: 'type',
  reason: 'reason',
  kind: 'regarding.kind',
  namespace: 'regarding.namespace',
  source: 'source.component',
}

// --- reading an event ---------------------------------------------------------

/** Most recent observation: the series' last time, then the legacy last timestamp, then eventTime. */
export function eventLastSeen(event: K8sEvent): string | undefined {
  return event.series?.lastObservedTime || event.deprecatedLastTimestamp || event.eventTime || event.metadata?.creationTimestamp || undefined
}

/** First observation. */
export function eventFirstSeen(event: K8sEvent): string | undefined {
  return event.eventTime || event.deprecatedFirstTimestamp || event.metadata?.creationTimestamp || undefined
}

/** How many times it happened (a series count, else the legacy count, else 1). */
export function eventCount(event: K8sEvent): number {
  const count = event.series?.count ?? event.deprecatedCount
  return typeof count === 'number' && count > 0 ? count : 1
}

/** The component that reported it. */
export function eventSource(event: K8sEvent): string | undefined {
  return event.reportingController || event.deprecatedSource?.component || undefined
}

/** Stable identity: the event's uid, else namespace/name. */
export function eventIdentity(event: K8sEvent): string | undefined {
  const { uid, name, namespace } = event.metadata ?? {}
  if (uid)
    return uid
  return name ? `${namespace ?? ''}/${name}` : undefined
}

/** The reference with its API group split out of `apiVersion` (`apps/v1` → `apps`, `v1` → core). */
export function eventObjectRef(ref: K8sObjectReference | undefined) {
  if (!ref)
    return undefined
  const apiVersion = ref.apiVersion
  const apiGroup = apiVersion === undefined ? undefined : apiVersion.includes('/') ? apiVersion.split('/')[0] : ''
  return { ...ref, apiGroup }
}

function fieldValue(event: K8sEvent, field: EventFilterField): string | undefined {
  switch (field) {
    case 'type':
      return event.type
    case 'reason':
      return event.reason
    case 'kind':
      return event.regarding?.kind
    case 'namespace':
      return event.regarding?.namespace
    case 'source':
      return eventSource(event)
  }
}

// --- rows ---------------------------------------------------------------------

/** The event as a `LogEntry`: last seen as its time, the note as its line, the event itself as `data`. */
export function eventToLogEntry(event: K8sEvent): LogEntry<K8sEvent> {
  const { date, ns } = isoToNs(eventLastSeen(event))
  const labels: Record<string, string> = {}
  const put = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '')
      labels[key] = String(value)
  }
  put('type', event.type)
  put('reason', event.reason)
  put('kind', event.regarding?.kind)
  put('name', event.regarding?.name)
  put('namespace', event.regarding?.namespace)
  put('source', eventSource(event))
  put('instance', event.reportingInstance || event.deprecatedSource?.host)
  put('action', event.action)
  const count = eventCount(event)
  if (count > 1)
    put('count', count)
  return {
    id: eventIdentity(event) ?? `${ns}:${event.reason ?? ''}`,
    timestamp: date,
    timestampNs: ns,
    line: event.note ?? '',
    labels,
    data: event,
  }
}

/** The event behind an entry made by `eventToLogEntry`. */
export function eventFromEntry(entry: LogEntry): K8sEvent | undefined {
  const data = entry.data as K8sEvent | undefined
  return data && typeof data === 'object' && 'metadata' in data ? data : undefined
}

// --- filters ------------------------------------------------------------------

/** Longest value kept from filters or search. */
const MAX_VALUE_LENGTH = 512

/**
 * Whether a value can go into a field selector unchanged. The server splits
 * on `,` and on the first `=` / `!=` and trims, with no escaping, so a value
 * with any of those (or with outer spaces) would change the selector itself.
 */
export function isEventSelectorValue(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  return value.length > 0 && value.length <= MAX_VALUE_LENGTH && value.trim() === value && !/[,=!\u0000-\u001F\u007F]/.test(value)
}

function selected(filters: LogFilters, field: EventFilterField): string[] {
  const values = Object.hasOwn(filters, field) ? filters[field] : undefined
  return [...new Set((values ?? []).filter(v => v !== '' && v.length <= MAX_VALUE_LENGTH))]
}

export interface EventQueryPlan {
  /** Field selector for `EventQuery`; undefined when nothing can be sent. */
  fieldSelector?: string
  /** Filters the server can't apply, checked on each loaded row. */
  clientFilters: LogFilters
  /** Search text, lower-cased and trimmed; matched on each loaded row. */
  search?: string
  /** Something is applied in the browser: pages may hold fewer rows than they fetched. */
  clientSide: boolean
}

/**
 * Split the explorer's filters and search into what `EventQuery` can apply
 * (one exact value per field) and what has to be checked on loaded rows.
 * Unknown filter names are ignored.
 */
export function planEventQuery(filters: LogFilters, search = ''): EventQueryPlan {
  const terms: string[] = []
  const clientFilters: LogFilters = {}
  for (const field of EVENT_FILTER_FIELDS) {
    const values = selected(filters, field)
    if (values.length === 0)
      continue
    if (values.length === 1 && isEventSelectorValue(values[0]!))
      terms.push(`${SELECTOR_PATHS[field]}=${values[0]}`)
    else
      clientFilters[field] = values
  }
  const query = search.trim().toLowerCase().slice(0, MAX_VALUE_LENGTH) || undefined
  return {
    fieldSelector: terms.length ? terms.join(',') : undefined,
    clientFilters,
    search: query,
    clientSide: Object.keys(clientFilters).length > 0 || !!query,
  }
}

/** Text the search is matched against: what the table shows. */
function searchableText(event: K8sEvent): string {
  return [
    event.note,
    event.reason,
    event.type,
    event.regarding?.kind,
    event.regarding?.name,
    event.regarding?.namespace,
    eventSource(event),
  ].filter(Boolean).join('\n').toLowerCase()
}

/**
 * Whether an event passes the filters and search, by the same rules as the
 * query: every field ANDed, values within a field ORed, search a
 * case-insensitive substring of the message, reason, type, object and source.
 */
export function matchEvent(event: K8sEvent, filters: LogFilters, search = ''): boolean {
  for (const field of EVENT_FILTER_FIELDS) {
    const values = selected(filters, field)
    if (values.length > 0 && !values.includes(fieldValue(event, field) ?? ''))
      return false
  }
  const query = search.trim().toLowerCase()
  return !query || searchableText(event).includes(query)
}

// --- facets -------------------------------------------------------------------

const TYPE_ORDER = ['Warning', 'Normal']

function orderOptions(field: EventFilterField, options: { value: string, count?: number }[]) {
  if (field !== 'type')
    return options
  const rank = (v: string) => (TYPE_ORDER.includes(v) ? TYPE_ORDER.indexOf(v) : TYPE_ORDER.length)
  return [...options].sort((a, b) => rank(a.value) - rank(b.value))
}

/** Sidebar facets from an `EventFacetQuery` result, in filter order. */
export function eventFacetsFromResult(result: SourceFacetsResult, fields: readonly EventFilterField[] = EVENT_FILTER_FIELDS): LogFacet[] {
  return fields.map(field => ({
    name: field,
    label: EVENT_FILTER_LABELS[field],
    options: orderOptions(field, (result[EVENT_FACET_PATHS[field]] ?? []).filter(v => v.value)),
  }))
}

/** Sidebar facets counted from loaded rows, for a client without `facets`. */
export function eventFacetsFromEvents(events: readonly K8sEvent[], fields: readonly EventFilterField[] = EVENT_FILTER_FIELDS): LogFacet[] {
  return fields.map((field) => {
    const counts = new Map<string, number>()
    for (const event of events) {
      const value = fieldValue(event, field)
      if (value)
        counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    const options = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }))
    return { name: field, label: EVENT_FILTER_LABELS[field], options: orderOptions(field, options) }
  })
}
