/**
 * Audit events as the Activity API serves them: `AuditLogQuery` results
 * (Kubernetes `audit.k8s.io/v1` Events) and `AuditLogFacetsQuery`. Mirrors
 * pkg/apis/activity/v1alpha1/types_auditlogquery.go and
 * types_auditlogfacetsquery.go in milo-os/activity. Audit logs have no
 * watch, so there is no live mode.
 */
import type { ActivityScope } from '../../../activity/types'
import type { SourceFacetsResult, SourceRequestOptions } from '../shared/types'

export interface AuditUserInfo {
  username?: string
  uid?: string
  groups?: string[]
  extra?: Record<string, string[]>
}

export interface AuditObjectReference {
  resource?: string
  namespace?: string
  name?: string
  uid?: string
  apiGroup?: string
  apiVersion?: string
  resourceVersion?: string
  subresource?: string
}

/** A Kubernetes `audit.k8s.io/v1` Event. */
export interface AuditEvent {
  apiVersion?: string
  kind?: string
  level?: string
  auditID: string
  stage?: string
  requestURI?: string
  verb?: string
  user?: AuditUserInfo
  impersonatedUser?: AuditUserInfo
  sourceIPs?: string[]
  userAgent?: string
  objectRef?: AuditObjectReference
  responseStatus?: {
    code?: number
    status?: string
    message?: string
    reason?: string
  }
  requestObject?: unknown
  responseObject?: unknown
  requestReceivedTimestamp?: string
  stageTimestamp?: string
  annotations?: Record<string, string>
}

export interface AuditLogQuerySpec {
  startTime: string
  endTime: string
  /** CEL over verb, auditID, objectRef.*, user.username / uid, responseStatus.code. */
  filter?: string
  limit?: number
  continue?: string
}

export interface AuditLogQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'AuditLogQuery'
  spec: AuditLogQuerySpec
  status?: {
    results?: AuditEvent[]
    continue?: string
    effectiveStartTime?: string
    effectiveEndTime?: string
  }
}

export interface AuditLogFacetsQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'AuditLogFacetsQuery'
  spec: {
    timeRange?: { start?: string, end?: string }
    filter?: string
    facets: { field: string, limit?: number }[]
  }
  status?: { facets?: { field: string, values?: { value: string, count: number }[] }[] }
}

/** One page of audit events, newest first. */
export interface AuditLogsListRequest {
  scope: ActivityScope
  startTime: string
  endTime: string
  /** The CEL filter, already built (see `buildAuditLogCel`). */
  filter?: string
  limit: number
  continue?: string
}

export interface AuditLogsListResult {
  items: AuditEvent[]
  continue?: string
}

export interface AuditLogsFacetsRequest {
  scope: ActivityScope
  /** Field paths, e.g. `objectRef.resource` (`AUDIT_LOG_FACET_PATHS`). */
  fields: string[]
  /** CEL narrowing what's counted (the host's fixed filter, not the reader's picks). */
  filter?: string
  startTime: string
  endTime: string
  limit?: number
}

/**
 * How audit events are fetched. `createAuditLogsHttpClient` implements it
 * over HTTP; hosts with their own transport (or tests) implement it
 * directly. Errors with a numeric `status` are HTTP errors: 4xx are not
 * retried.
 */
export interface AuditLogsClient {
  list: (request: AuditLogsListRequest, options: SourceRequestOptions) => Promise<AuditLogsListResult>
  /** Distinct values for the filter sidebar. Without it the options come from the loaded rows. */
  facets?: (request: AuditLogsFacetsRequest, options: SourceRequestOptions) => Promise<SourceFacetsResult>
}
