'use client'

import type { ElementType } from 'react'
import type { ActivityScope } from '../../activity/types'
import type { LogsExplorerProps } from '../components/explorer'
import type { LogFilters, LogTimeRange } from '../types'
import type { UseAuditLogsOptions } from './audit-logs/use-audit-logs'
import type { UseEventsLogsOptions } from './events/use-events-logs'
import type { SourceLinkResolver } from './shared/types'
import { useControllableState } from '../../../base/hooks'
import { LogsExplorer } from '../components/explorer'
import { LogsRoot } from '../components/root'
import { resolveLogTimeRange } from '../utils/time-range'
import { AuditLogCelFilter } from './audit-logs/cel-filter'
import { useAuditLogs } from './audit-logs/use-audit-logs'
import { useEventsLogs } from './events/use-events-logs'
import { LAST_24_HOURS } from './url-state'

/** View state a source explorer holds, each part controllable like `Logs.Root`'s. */
export interface SourceExplorerViewProps {
  timeRange?: LogTimeRange
  defaultTimeRange?: LogTimeRange
  onTimeRangeChange?: (range: LogTimeRange) => void
  filters?: LogFilters
  defaultFilters?: LogFilters
  onFiltersChange?: (filters: LogFilters) => void
  search?: string
  defaultSearch?: string
  onSearchChange?: (search: string) => void
  selectedId?: string | null
  defaultSelectedId?: string | null
  onSelectedIdChange?: (id: string | null) => void
}

interface SourceExplorerBaseProps extends SourceExplorerViewProps {
  scope: ActivityScope
  /** Links resources mentioned in rows and details. Pass a stable function. */
  resolveLink?: SourceLinkResolver
  /** Renders those links, e.g. React Router's `Link`. */
  linkComponent?: ElementType
  /** Passed to `Logs.Explorer`. The timeline is off unless you turn it on. */
  explorer?: LogsExplorerProps
  className?: string
}

function useView(props: SourceExplorerViewProps) {
  const [timeRange, setTimeRange] = useControllableState(props.timeRange, props.defaultTimeRange ?? resolveLogTimeRange(LAST_24_HOURS), props.onTimeRangeChange)
  const [filters, setFilters] = useControllableState(props.filters, props.defaultFilters ?? {}, props.onFiltersChange)
  const [search, setSearch] = useControllableState(props.search, props.defaultSearch ?? '', props.onSearchChange)
  const [selectedId, setSelectedId] = useControllableState(props.selectedId, props.defaultSelectedId ?? null, props.onSelectedIdChange)
  return {
    timeRange,
    onTimeRangeChange: setTimeRange,
    filters,
    onFiltersChange: setFilters,
    search,
    onSearchChange: setSearch,
    selectedId,
    onSelectedIdChange: setSelectedId,
  }
}

export interface EventsExplorerProps
  extends SourceExplorerBaseProps,
  Pick<UseEventsLogsOptions, 'client' | 'pageSize' | 'rawObject' | 'columns' | 'facets'> {
  live?: boolean
  defaultLive?: boolean
  onLiveChange?: (live: boolean) => void
}

/**
 * Kubernetes events in the log explorer, ready to drop in: `useEventsLogs`
 * over `Logs.Root` and `Logs.Explorer`, with the last 24 hours by default
 * and no timeline. Control any part of the view (for example with
 * `useEventsUrlState()`), or leave it to the explorer.
 */
export function EventsExplorer({
  client,
  scope,
  resolveLink,
  linkComponent,
  pageSize,
  rawObject,
  columns,
  facets,
  live: liveProp,
  defaultLive = false,
  onLiveChange,
  explorer,
  className,
  ...viewProps
}: EventsExplorerProps) {
  const view = useView(viewProps)
  const [live, setLive] = useControllableState(liveProp, defaultLive, onLiveChange)
  const source = useEventsLogs({ client, scope, ...view, live, pageSize, rawObject, columns, facets, resolveLink })
  return (
    <LogsRoot {...view} {...source} live={live} onLiveChange={setLive} linkComponent={linkComponent} className={className}>
      <LogsExplorer timeline={false} {...explorer} />
    </LogsRoot>
  )
}

export interface AuditLogsExplorerProps
  extends SourceExplorerBaseProps,
  Pick<UseAuditLogsOptions, 'client' | 'extra' | 'pageSize' | 'payloads' | 'rawObject' | 'columns' | 'facets'> {
  /** Offer the free-form CEL filter in the toolbar. Default false. */
  celFilter?: boolean
  cel?: string
  defaultCel?: string
  onCelChange?: (cel: string) => void
}

/**
 * Audit logs in the log explorer, ready to drop in: `useAuditLogs` over
 * `Logs.Root` and `Logs.Explorer`, with the last 24 hours by default, no
 * timeline and no Live toggle. `celFilter` adds the CEL button.
 */
export function AuditLogsExplorer({
  client,
  scope,
  extra,
  resolveLink,
  linkComponent,
  pageSize,
  payloads,
  rawObject,
  columns,
  facets,
  celFilter = false,
  cel: celProp,
  defaultCel = '',
  onCelChange,
  explorer,
  className,
  ...viewProps
}: AuditLogsExplorerProps) {
  const view = useView(viewProps)
  const [cel, setCel] = useControllableState(celProp, defaultCel, onCelChange)
  const source = useAuditLogs({ client, scope, ...view, cel: celFilter ? cel : undefined, extra, pageSize, payloads, rawObject, columns, facets, resolveLink })
  return (
    <LogsRoot {...view} {...source} linkComponent={linkComponent} className={className}>
      <LogsExplorer
        timeline={false}
        {...explorer}
        toolbar={(
          <>
            {celFilter && <AuditLogCelFilter value={cel} onChange={setCel} />}
            {explorer?.toolbar}
          </>
        )}
      />
    </LogsRoot>
  )
}
