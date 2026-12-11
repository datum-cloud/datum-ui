import type { LogColumnId, LogsLabels } from '../types'

export const DEFAULT_LOG_COLUMNS: readonly LogColumnId[] = [
  'time',
  'severity',
  'status',
  'service',
  'path',
  'message',
]

export const CANONICAL_FACET_NAMES = ['severity', 'service_name', 'resource_name'] as const

export const FACET_LABELS: Record<string, string> = {
  severity: 'Severity',
  service_name: 'Service',
  resource_name: 'Resource',
  host: 'Host',
}

export const SEVERITY_ORDER = ['ERROR', 'FATAL', 'WARN', 'WARNING', 'INFO', 'DEBUG', 'TRACE'] as const

export const DEFAULT_LOGQL_MATCHER = '{service_name=~".+"}'

export const DEFAULT_LOGS_LABELS: LogsLabels = {
  search: 'Search logs...',
  emptyTitle: 'No logs in this time range',
  errorTitle: 'Couldn\'t load logs',
  end: 'End of results',
  detailTitle: 'Log details',
}

/** The filter sidebar's width in px, as wide as the list rail in Datum's portals. */
export const LOGS_FILTERS_WIDTH = 240
