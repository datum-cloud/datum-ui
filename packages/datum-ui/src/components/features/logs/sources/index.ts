import { AuditLogCelFilter } from './audit-logs/cel-filter'
import { AuditActor, AuditLogDetail, AuditStatus } from './audit-logs/components'
import { EventDetail, EventTypeBadge } from './events/components'
import { AuditLogsExplorer, EventsExplorer } from './explorers'

/**
 * Kubernetes events in the log explorer. `Events.Explorer` is ready to drop
 * in; `useEventsLogs` gives the props to compose `Logs.*` yourself.
 */
export const Events = {
  Explorer: EventsExplorer,
  Detail: EventDetail,
  TypeBadge: EventTypeBadge,
} as const

/**
 * Audit logs in the log explorer. `AuditLogs.Explorer` is ready to drop in;
 * `useAuditLogs` gives the props to compose `Logs.*` yourself.
 */
export const AuditLogs = {
  Explorer: AuditLogsExplorer,
  CelFilter: AuditLogCelFilter,
  Detail: AuditLogDetail,
  Actor: AuditActor,
  Status: AuditStatus,
} as const

export type { AuditLogCelFilterProps } from './audit-logs/cel-filter'
export { createAuditLogsHttpClient } from './audit-logs/client'
export type { AuditLogsHttpClientOptions } from './audit-logs/client'
export { AUDIT_LOG_COLUMN_IDS, auditLogColumns, auditLogDetailRenderers } from './audit-logs/columns'
export type { AuditLogColumnId, AuditLogColumnsOptions } from './audit-logs/columns'
export type { AuditLogDetailProps } from './audit-logs/components'
export {
  AUDIT_LOG_FACET_PATHS,
  AUDIT_LOG_FILTER_FIELDS,
  AUDIT_LOG_FILTER_LABELS,
  AUDIT_STATUS_CLASSES,
  auditActor,
  auditCelProblem,
  auditClientName,
  auditEventFromEntry,
  auditEventToLogEntry,
  auditLogFacetsFromEvents,
  auditLogFacetsFromResult,
  auditLogTitle,
  auditObjectRef,
  auditStatusClass,
  buildAuditLogCel,
  CORE_API_GROUP,
  isBalancedCel,
  MAX_AUDIT_CEL_LENGTH,
} from './audit-logs/model'
export type { AuditActorKind, AuditLogCelInput, AuditLogFilterField, AuditStatusClass } from './audit-logs/model'
export type {
  AuditEvent,
  AuditLogFacetsQuery,
  AuditLogQuery,
  AuditLogQuerySpec,
  AuditLogsClient,
  AuditLogsFacetsRequest,
  AuditLogsListRequest,
  AuditLogsListResult,
  AuditObjectReference,
  AuditUserInfo,
} from './audit-logs/types'
export { useAuditLogs } from './audit-logs/use-audit-logs'
export type { UseAuditLogsOptions } from './audit-logs/use-audit-logs'
export { createEventsHttpClient, EVENTS_WATCH_PATH } from './events/client'
export type { EventsHttpClientOptions } from './events/client'
export { EVENT_COLUMN_IDS, eventDetailRenderers, eventLogColumns } from './events/columns'
export type { EventColumnId, EventLogColumnsOptions } from './events/columns'
export type { EventDetailProps } from './events/components'
export {
  EVENT_FACET_PATHS,
  EVENT_FILTER_FIELDS,
  EVENT_FILTER_LABELS,
  eventCount,
  eventFacetsFromEvents,
  eventFacetsFromResult,
  eventFirstSeen,
  eventFromEntry,
  eventIdentity,
  eventLastSeen,
  eventObjectRef,
  eventSource,
  eventToLogEntry,
  isEventSelectorValue,
  matchEvent,
  planEventQuery,
} from './events/model'
export type { EventFilterField, EventQueryPlan } from './events/model'
export type {
  EventFacetQuery,
  EventQuery,
  EventQuerySpec,
  EventRecord,
  EventsClient,
  EventsFacetsRequest,
  EventsListRequest,
  EventsListResult,
  EventsWatchRequest,
  K8sEvent,
  K8sEventType,
  K8sObjectReference,
} from './events/types'
export { useEventsLogs } from './events/use-events-logs'
export type { UseEventsLogsOptions } from './events/use-events-logs'
export type { AuditLogsExplorerProps, EventsExplorerProps, SourceExplorerViewProps } from './explorers'
export { RawJson } from './shared/detail-parts'
export type { RawJsonProps } from './shared/detail-parts'
export { ACTIVITY_API_PATH, isRejectedCursor } from './shared/http'
export type { SourceFetch, SourceHttpClientOptions } from './shared/http'
export type { LogsSourceProps } from './shared/source-props'
export { lastTwentyFourHours, logTimeRangeToApi } from './shared/time'
export type { SourceTimeBounds } from './shared/time'
export type { SourceFacetsResult, SourceFacetValue, SourceLinkResolver, SourceResourceRef } from './shared/types'
export type { SourceWatchEvent, SourceWatchEventType, SourceWatchRequest, SourceWatchStatus } from './shared/use-source-watch'
export { LAST_24_HOURS, useAuditLogsUrlState, useEventsUrlState } from './url-state'
export type { AuditLogsUrlStateProps } from './url-state'
