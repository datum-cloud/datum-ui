'use client'

import type { SourceLinkResolver } from '../shared/types'
import type { K8sEvent, K8sObjectReference } from './types'
import { exactTime } from '../../../activity/utils/compact-time'
import { LogsDetailSection } from '../../components/detail'
import { LogsSeverityBadge } from '../../components/status-badge'
import { DetailFields, RawJson } from '../shared/detail-parts'
import { ResourceName } from '../shared/resource-name'
import { eventCount, eventFirstSeen, eventLastSeen, eventObjectRef, eventSource } from './model'

/** Warning or Normal, as a badge with its word (never colour alone). */
export function EventTypeBadge({ type }: { type?: string }) {
  return <LogsSeverityBadge severity={type || undefined} />
}

function time(ts: string | undefined) {
  return ts ? <time dateTime={ts}>{exactTime(ts) ?? ts}</time> : undefined
}

function objectFields(ref: K8sObjectReference, resolveLink: SourceLinkResolver | undefined, what: string) {
  const resolved = eventObjectRef(ref)!
  return [
    { label: 'Kind', value: ref.kind },
    {
      label: 'Name',
      value: ref.name ? <ResourceName resource={resolved} resolveLink={resolveLink} type="" /> : undefined,
      copy: ref.name ? { text: ref.name, label: `Copy ${what} name` } : undefined,
    },
    { label: 'Namespace', value: ref.namespace },
    { label: 'API version', value: ref.apiVersion },
    { label: 'UID', value: ref.uid, copy: ref.uid ? { text: ref.uid, label: `Copy ${what} UID` } : undefined },
    { label: 'Field path', value: ref.fieldPath },
  ]
}

export interface EventDetailProps {
  event: K8sEvent
  resolveLink?: SourceLinkResolver
  /** The whole event as JSON, collapsed. Default false. */
  rawObject?: boolean
}

/** The detail sections for one event: the involved object, the related one, the event's own fields, and (opt-in) its JSON. */
export function EventDetail({ event, resolveLink, rawObject = false }: EventDetailProps) {
  const count = eventCount(event)
  const meta = event.metadata ?? {}
  return (
    <>
      {event.regarding && (
        <LogsDetailSection title="Involved object">
          <DetailFields fields={objectFields(event.regarding, resolveLink, 'object')} />
        </LogsDetailSection>
      )}
      {event.related && (
        <LogsDetailSection title="Related object">
          <DetailFields fields={objectFields(event.related, resolveLink, 'related object')} />
        </LogsDetailSection>
      )}
      <LogsDetailSection title="Event">
        <DetailFields
          fields={[
            { label: 'Type', value: event.type, mono: false },
            { label: 'Reason', value: event.reason },
            { label: 'Action', value: event.action },
            { label: 'Count', value: String(count) },
            { label: 'First seen', value: time(eventFirstSeen(event)), mono: false },
            { label: 'Last seen', value: time(eventLastSeen(event)), mono: false },
            { label: 'Source', value: eventSource(event) },
            { label: 'Instance', value: event.reportingInstance || event.deprecatedSource?.host },
            { label: 'Name', value: meta.name, copy: meta.name ? { text: meta.name, label: 'Copy event name' } : undefined },
            { label: 'Namespace', value: meta.namespace },
            { label: 'UID', value: meta.uid, copy: meta.uid ? { text: meta.uid, label: 'Copy event UID' } : undefined },
          ]}
        />
      </LogsDetailSection>
      {rawObject && <RawJson title="Raw object" value={event} />}
    </>
  )
}
