'use client'

import type { LogColumnSpec, LogEntry } from '../../types'
import type { SourceLinkResolver } from '../shared/types'
import { LogsHttpStatusChip } from '../../components/status-badge'
import { parseUserAgent } from '../../utils/user-agent'
import { ResourceName } from '../shared/resource-name'
import { AuditActor, AuditLogDetail, AuditStatus } from './components'
import { auditClientName, auditEventFromEntry, auditLogTitle, auditObjectRef, auditResourcePath } from './model'

/** Column ids `auditLogColumns` can return, in their default order. */
export const AUDIT_LOG_COLUMN_IDS = ['time', 'status', 'verb', 'resource', 'namespace', 'user', 'client'] as const
export type AuditLogColumnId = (typeof AUDIT_LOG_COLUMN_IDS)[number]

export interface AuditLogColumnsOptions {
  /** Which columns, in order. Default all of `AUDIT_LOG_COLUMN_IDS`. */
  columns?: readonly AuditLogColumnId[]
  /** Links the object a request touched. */
  resolveLink?: SourceLinkResolver
}

/** Table columns for audit rows (made by `auditEventToLogEntry`). */
export function auditLogColumns({ columns = AUDIT_LOG_COLUMN_IDS, resolveLink }: AuditLogColumnsOptions = {}): LogColumnSpec[] {
  const all: Record<AuditLogColumnId, LogColumnSpec> = {
    time: 'time',
    status: {
      id: 'status',
      header: 'Status',
      size: 'hug',
      cell: ({ entry }) => <AuditStatus code={auditEventFromEntry(entry)?.responseStatus?.code} />,
    },
    verb: {
      id: 'verb',
      header: 'Verb',
      size: 'hug',
      cell: ({ entry }) => auditEventFromEntry(entry)?.verb ?? '—',
    },
    resource: {
      id: 'resource',
      header: 'Resource',
      size: 'fill',
      className: 'truncate',
      cell: ({ entry }) => {
        const event = auditEventFromEntry(entry)
        const ref = auditObjectRef(event)
        if (!ref?.resource)
          return <span className="text-muted-foreground" title={event?.requestURI}>{event?.requestURI ?? '—'}</span>
        return <ResourceName resource={ref} resolveLink={resolveLink} type={auditResourcePath(event!)} />
      },
    },
    namespace: {
      id: 'namespace',
      header: 'Namespace',
      size: 'fixed',
      width: 140,
      className: 'text-muted-foreground truncate',
      cell: ({ entry }) => {
        const ns = auditEventFromEntry(entry)?.objectRef?.namespace
        return ns ? <span title={ns}>{ns}</span> : '—'
      },
    },
    user: {
      id: 'user',
      header: 'User',
      size: 'fixed',
      width: 200,
      className: 'truncate',
      // max-w-full so a long name ends in an ellipsis at the column edge.
      cell: ({ entry }) => <AuditActor username={auditEventFromEntry(entry)?.user?.username} className="max-w-full" />,
    },
    client: {
      id: 'client',
      header: 'Client',
      size: 'fixed',
      width: 140,
      className: 'text-muted-foreground truncate',
      cell: ({ entry }) => {
        const ua = auditEventFromEntry(entry)?.userAgent
        const name = auditClientName(ua) ?? (ua ? parseUserAgent(ua)?.summary : undefined)
        return name ? <span title={ua}>{name}</span> : '—'
      },
    },
  }
  return columns.map(id => all[id])
}

/** Root render props for audit rows: verb and target as the title, the response code as the badge, `AuditLogDetail` as the sections. */
export function auditLogDetailRenderers(options: { resolveLink?: SourceLinkResolver, payloads?: boolean, rawObject?: boolean } = {}) {
  return {
    renderDetailTitle: (entry: LogEntry) => {
      const event = auditEventFromEntry(entry)
      return event ? auditLogTitle(event) : 'Audit event'
    },
    renderDetailBadge: (entry: LogEntry) => {
      const code = auditEventFromEntry(entry)?.responseStatus?.code
      return code === undefined ? null : <LogsHttpStatusChip status={code} />
    },
    renderDetail: (entry: LogEntry) => {
      const event = auditEventFromEntry(entry)
      return event
        ? <AuditLogDetail event={event} resolveLink={options.resolveLink} payloads={options.payloads} rawObject={options.rawObject} />
        : null
    },
  }
}
