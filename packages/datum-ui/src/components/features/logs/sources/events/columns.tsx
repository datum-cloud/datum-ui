'use client'

import type { LogColumnSpec, LogEntry } from '../../types'
import type { SourceLinkResolver } from '../shared/types'
import { ResourceName } from '../shared/resource-name'
import { EventDetail, EventTypeBadge } from './components'
import { eventCount, eventFromEntry, eventObjectRef, eventSource } from './model'

/** Column ids `eventLogColumns` can return, in their default order. */
export const EVENT_COLUMN_IDS = ['time', 'type', 'reason', 'object', 'message', 'count', 'source'] as const
export type EventColumnId = (typeof EVENT_COLUMN_IDS)[number]

export interface EventLogColumnsOptions {
  /** Which columns, in order. Default all of `EVENT_COLUMN_IDS`. */
  columns?: readonly EventColumnId[]
  /** Links the involved object. */
  resolveLink?: SourceLinkResolver
}

/** Table columns for event rows (made by `eventToLogEntry`). */
export function eventLogColumns({ columns = EVENT_COLUMN_IDS, resolveLink }: EventLogColumnsOptions = {}): LogColumnSpec[] {
  const all: Record<EventColumnId, LogColumnSpec> = {
    time: 'time',
    type: {
      id: 'type',
      header: 'Type',
      size: 'hug',
      cell: ({ entry }) => <EventTypeBadge type={eventFromEntry(entry)?.type} />,
    },
    reason: {
      id: 'reason',
      header: 'Reason',
      size: 'fixed',
      width: 160,
      className: 'truncate font-medium',
      cell: ({ entry }) => {
        const reason = eventFromEntry(entry)?.reason
        return reason ? <span title={reason}>{reason}</span> : <span className="text-muted-foreground">—</span>
      },
    },
    object: {
      id: 'object',
      header: 'Object',
      size: 'fixed',
      width: 220,
      className: 'truncate',
      cell: ({ entry }) => {
        const ref = eventObjectRef(eventFromEntry(entry)?.regarding)
        return ref ? <ResourceName resource={ref} resolveLink={resolveLink} /> : <span className="text-muted-foreground">—</span>
      },
    },
    message: {
      id: 'message',
      header: 'Message',
      size: 'fill',
      className: 'truncate',
      cell: ({ entry }) => <span title={entry.line}>{entry.line}</span>,
    },
    count: {
      id: 'count',
      header: 'Count',
      size: 'hug',
      className: 'text-muted-foreground text-right tabular-nums',
      cell: ({ entry }) => {
        const event = eventFromEntry(entry)
        const count = event ? eventCount(event) : 1
        return count > 1
          ? <span aria-label={`${count} times`} title={`${count} times`}>{`×${count}`}</span>
          : null
      },
    },
    source: {
      id: 'source',
      header: 'Source',
      size: 'fixed',
      width: 150,
      className: 'text-muted-foreground truncate',
      cell: ({ entry }) => {
        const event = eventFromEntry(entry)
        const source = event ? eventSource(event) : undefined
        return source ? <span title={source}>{source}</span> : '—'
      },
    },
  }
  return columns.map(id => all[id])
}

/** Root render props for event rows: the reason as the title, the type as the badge, `EventDetail` as the sections. */
export function eventDetailRenderers(options: { resolveLink?: SourceLinkResolver, rawObject?: boolean } = {}) {
  return {
    renderDetailTitle: (entry: LogEntry) => eventFromEntry(entry)?.reason || 'Event',
    renderDetailBadge: (entry: LogEntry) => <EventTypeBadge type={eventFromEntry(entry)?.type} />,
    renderDetail: (entry: LogEntry) => {
      const event = eventFromEntry(entry)
      return event ? <EventDetail event={event} resolveLink={options.resolveLink} rawObject={options.rawObject} /> : null
    },
  }
}
