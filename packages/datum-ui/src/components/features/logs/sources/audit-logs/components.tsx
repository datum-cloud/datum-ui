'use client'

import type { LucideIcon } from 'lucide-react'
import type { SourceLinkResolver } from '../shared/types'
import type { AuditActorKind } from './model'
import type { AuditEvent } from './types'
import { Cpu, KeyRound } from 'lucide-react'
import { cn } from '../../../../../utils/cn'
import { Icon } from '../../../../icons/icon-wrapper'
import { exactTime } from '../../../activity/utils/compact-time'
import { LogsDetailSection } from '../../components/detail'
import { LogsHttpStatusChip } from '../../components/status-badge'
import { parseUserAgent } from '../../utils/user-agent'
import { DetailFields, RawJson } from '../shared/detail-parts'
import { ResourceName } from '../shared/resource-name'
import { auditActor, auditLatencyMs, auditObjectRef, CORE_API_GROUP } from './model'

const ACTOR_ICONS: Partial<Record<AuditActorKind, { icon: LucideIcon, label: string }>> = {
  serviceaccount: { icon: KeyRound, label: 'Service account' },
  system: { icon: Cpu, label: 'System' },
}

/** The user who made a request: service accounts as `namespace/name` with a key, system identities with a chip. */
export function AuditActor({ username, className }: { username?: string, className?: string }) {
  const actor = auditActor(username)
  const mark = ACTOR_ICONS[actor.kind]
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)} title={username} data-actor-kind={actor.kind}>
      {mark && (
        <>
          <Icon icon={mark.icon} size={12} className="text-muted-foreground shrink-0" aria-hidden />
          <span className="sr-only">{`${mark.label}: `}</span>
        </>
      )}
      <span className="min-w-0 truncate">{actor.label}</span>
    </span>
  )
}

/** The response code as a badge in its class's colour; the number carries the meaning. */
export function AuditStatus({ code }: { code?: number }) {
  if (code === undefined)
    return <span className="text-muted-foreground">—</span>
  return <LogsHttpStatusChip status={code} />
}

function time(ts: string | undefined) {
  return ts ? <time dateTime={ts}>{exactTime(ts) ?? ts}</time> : undefined
}

function copy(text: string | undefined, label: string) {
  return text ? { text, label } : undefined
}

const ACTOR_KIND_LABEL: Record<AuditActorKind, string> = {
  user: 'Person',
  serviceaccount: 'Service account',
  system: 'System',
}

export interface AuditLogDetailProps {
  event: AuditEvent
  resolveLink?: SourceLinkResolver
  /** The request and response bodies, each collapsed until opened. Default true. */
  payloads?: boolean
  /** The whole audit event as JSON, collapsed. Default false. */
  rawObject?: boolean
}

/**
 * The detail sections for one audit event: the request, who made it and
 * from where, the response, the object, annotations, and the request and
 * response bodies (collapsed). Bodies can hold anything a client sent, so
 * this is for staff and provider tools.
 */
export function AuditLogDetail({ event, resolveLink, payloads = true, rawObject = false }: AuditLogDetailProps) {
  const latency = auditLatencyMs(event)
  const ref = auditObjectRef(event)
  const ua = event.userAgent
  const client = ua ? parseUserAgent(ua) : null
  const user = event.user
  const annotations = Object.entries(event.annotations ?? {})
  return (
    <>
      <LogsDetailSection title="Request">
        <DetailFields
          fields={[
            { label: 'Audit ID', value: event.auditID, copy: copy(event.auditID, 'Copy audit ID') },
            { label: 'Verb', value: event.verb },
            { label: 'Request URI', value: event.requestURI, copy: copy(event.requestURI, 'Copy request URI') },
            { label: 'Received', value: time(event.requestReceivedTimestamp), mono: false },
            { label: 'Completed', value: time(event.stageTimestamp), mono: false },
            { label: 'Latency', value: latency === undefined ? undefined : `${latency} ms` },
            { label: 'Stage', value: event.stage },
            { label: 'Level', value: event.level },
          ]}
        />
      </LogsDetailSection>
      <LogsDetailSection title="User">
        <DetailFields
          fields={[
            { label: 'Username', value: user?.username, copy: copy(user?.username, 'Copy username') },
            { label: 'Kind', value: ACTOR_KIND_LABEL[auditActor(user?.username).kind], mono: false },
            { label: 'UID', value: user?.uid, copy: copy(user?.uid, 'Copy user UID') },
            { label: 'Groups', value: user?.groups?.join(', ') },
            { label: 'Impersonating', value: event.impersonatedUser?.username },
            { label: 'Source IPs', value: event.sourceIPs?.join(', ') },
            {
              label: 'User agent',
              value: ua && (
                <>
                  {client && client.summary !== ua && <span className="block font-sans font-medium">{client.summary}</span>}
                  <span className="text-muted-foreground block">{ua}</span>
                </>
              ),
              copy: copy(ua, 'Copy user agent'),
            },
          ]}
        />
      </LogsDetailSection>
      {event.responseStatus && (
        <LogsDetailSection title="Response">
          <DetailFields
            fields={[
              { label: 'Code', value: event.responseStatus.code === undefined ? undefined : <AuditStatus code={event.responseStatus.code} /> },
              { label: 'Status', value: event.responseStatus.status },
              { label: 'Reason', value: event.responseStatus.reason },
              { label: 'Message', value: event.responseStatus.message, mono: false },
            ]}
          />
        </LogsDetailSection>
      )}
      {ref && (
        <LogsDetailSection title="Object">
          <DetailFields
            fields={[
              { label: 'Resource', value: ref.resource },
              { label: 'Subresource', value: ref.subresource },
              { label: 'API group', value: ref.apiGroup || CORE_API_GROUP },
              { label: 'API version', value: ref.apiVersion },
              { label: 'Namespace', value: ref.namespace },
              {
                label: 'Name',
                value: ref.name ? <ResourceName resource={ref} resolveLink={resolveLink} type="" /> : undefined,
                copy: copy(ref.name, 'Copy object name'),
              },
              { label: 'UID', value: ref.uid, copy: copy(ref.uid, 'Copy object UID') },
            ]}
          />
        </LogsDetailSection>
      )}
      {annotations.length > 0 && (
        <LogsDetailSection title="Annotations">
          <DetailFields fields={annotations.map(([key, value]) => ({ label: key, value }))} />
        </LogsDetailSection>
      )}
      {payloads && <RawJson title="Request object" value={event.requestObject} />}
      {payloads && <RawJson title="Response object" value={event.responseObject} />}
      {rawObject && <RawJson title="Raw event" value={event} />}
    </>
  )
}
