import type { ElementType, ReactNode } from 'react'

export interface LokiStream {
  stream: Record<string, string>
  values: Array<[timestampNs: string, line: string]>
}

export interface LokiQueryRangeResponse {
  status: 'success' | 'error'
  data?: {
    resultType: 'streams' | 'vector'
    result: LokiStream[]
  }
  errorType?: string
  error?: string
}

export interface LogEntry<TData = unknown> {
  id: string
  timestamp: Date
  timestampNs: string
  line: string
  labels: Record<string, string>
  /**
   * The source record the entry was made from (an event, an audit event),
   * for custom columns and detail sections. Loki entries have none.
   */
  data?: TData
}

export interface LogFacetOption {
  value: string
  count?: number
}

export interface LogFacet {
  name: string
  label: string
  options: LogFacetOption[]
}

export interface LogTimeRange {
  from: string
  to: string
  /**
   * Key of the relative preset this range came from (e.g. `last-30m`).
   * Absent for hand-picked absolute ranges. Pass through
   * `resolveLogTimeRange` to slide a preset window forward to "now".
   */
  preset?: string
}

export type LogFilters = Record<string, string[]>

/** One bar of the timeline histogram. `start` is inclusive, `end` exclusive. */
export interface LogHistogramBucket {
  start: string
  end: string
  count: number
}

export type LogColumnId
  = | 'time'
    | 'severity'
    | 'status'
    | 'service'
    | 'resource'
    | 'host'
    | 'path'
    | 'message'

/** How a column behaves in a full-width table. */
export type LogColumnSize = 'hug' | 'fixed' | 'fill'

export interface LogColumnCellContext {
  entry: LogEntry
  parsed: ParsedLogLine
  path: string | null
  message: string
}

/**
 * A logs table column. Pass a built-in `LogColumnId` or a custom column
 * so consumers can add Host / Request without CSS overrides.
 */
export interface LogColumnSkeletonContext {
  row: number
}

export interface LogColumn {
  id: string
  header: ReactNode
  size?: LogColumnSize
  /** Pixel width when `size` is `fixed`. Defaults to 160. */
  width?: number
  className?: string
  headerClassName?: string
  cell: (ctx: LogColumnCellContext) => ReactNode
  /** Placeholder that mirrors this cell's real content while logs load. */
  skeleton?: (ctx: LogColumnSkeletonContext) => ReactNode
}

export type LogColumnSpec = LogColumnId | LogColumn

export interface ParsedHttpLogLine {
  kind: 'http'
  method: string
  path: string
  status: number
  durationMs: number
}

export interface ParsedTextLogLine {
  kind: 'text'
  line: string
}

export type ParsedLogLine = ParsedHttpLogLine | ParsedTextLogLine

export interface BuildLogQLOptions {
  matchers?: LogFilters
  lineContains?: string
}

/**
 * State of a streaming source behind the Live toggle. `connecting` and
 * `reconnecting` read as such on the toggle; `error` reads "Not live".
 */
export type LogsLiveStatus = 'connecting' | 'live' | 'reconnecting' | 'error'

/** Every string the explorer renders that a data source may want to rename. */
export interface LogsLabels {
  /** Search placeholder and accessible name. */
  search: string
  /** Title of the empty state. */
  emptyTitle: string
  /** Title of the error state. */
  errorTitle: string
  /** Line under the last row once `hasMore` is false (with `onLoadMore`). */
  end: string
  /** Accessible title of the detail panel on small screens. */
  detailTitle: string
}

export type LogSeverity = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL' | (string & {})

export interface LogsRootProps {
  entries: readonly LogEntry[]
  facets?: readonly LogFacet[]
  /**
   * Bucketed counts for `Logs.Timeline`. Supply server-side counts (e.g. a
   * LogQL `count_over_time` range query) so the histogram reflects the whole
   * window rather than the loaded page. Defaults to bucketing `entries`
   * across `timeRange`.
   */
  histogram?: readonly LogHistogramBucket[]
  timeRange?: LogTimeRange
  defaultTimeRange?: LogTimeRange
  filters?: LogFilters
  defaultFilters?: LogFilters
  search?: string
  defaultSearch?: string
  live?: boolean
  defaultLive?: boolean
  selectedId?: string | null
  defaultSelectedId?: string | null
  /**
   * The first load: nothing to show yet, so the table, timeline and filters
   * draw skeletons. For later requests use `isFetching` instead.
   */
  isLoading?: boolean
  /**
   * A request is in flight while earlier results are still on screen (a
   * filter, search or range change, or a refresh). The explorer keeps those
   * results, dims the rows and shows a progress bar under the toolbar rather
   * than swapping to skeletons. Pair it with keeping previous data in your
   * query (TanStack's `placeholderData: keepPreviousData`). No bar while Live
   * is on, so each poll doesn't flash it.
   */
  isFetching?: boolean
  error?: ReactNode
  columns?: readonly LogColumnSpec[]
  onTimeRangeChange?: (range: LogTimeRange) => void
  onFiltersChange?: (filters: LogFilters) => void
  onSearchChange?: (search: string) => void
  onLiveChange?: (live: boolean) => void
  onSelectedIdChange?: (id: string | null) => void
  onRefresh?: () => void
  onExport?: (entries: readonly LogEntry[]) => void
  /**
   * More (older) entries exist. With `onLoadMore`, the table ends in a
   * footer that loads them when scrolled into view or clicked.
   */
  hasMore?: boolean
  /** A `onLoadMore` request is in flight. */
  isFetchingMore?: boolean
  /** The last `onLoadMore` failed. Shown in the footer with Retry; scrolling stops loading. */
  loadMoreError?: ReactNode
  /** Load the next page. Without it there is no footer, and `hasMore` is ignored. */
  onLoadMore?: () => void
  /** Extra detail sections for the open entry, rendered after Message. */
  renderDetail?: (entry: LogEntry) => ReactNode
  /** Replaces the detail panel's title (default: the request line, or the service). */
  renderDetailTitle?: (entry: LogEntry) => ReactNode
  /** Replaces the badge beside the detail title (default: HTTP status or severity). */
  renderDetailBadge?: (entry: LogEntry) => ReactNode
  /**
   * Renders `Logs.Link` hrefs, e.g. React Router's `Link`. It receives both
   * `href` and `to`. Default `<a>`.
   */
  linkComponent?: ElementType
  /**
   * Whether the Live toggle can work for this source. Default true. False
   * hides it (a source with no streaming, or one the server refused).
   */
  liveAvailable?: boolean
  /** State of the stream while Live is on, for sources that report it. */
  liveStatus?: LogsLiveStatus
  /** Strings, merged over the English defaults. */
  labels?: Partial<LogsLabels>
  className?: string
  children: ReactNode
}

export interface LogsContextValue {
  entries: readonly LogEntry[]
  facets: readonly LogFacet[]
  histogram: readonly LogHistogramBucket[]
  timeRange: LogTimeRange
  setTimeRange: (range: LogTimeRange) => void
  filters: LogFilters
  setFilters: (filters: LogFilters) => void
  toggleFilterValue: (name: string, value: string) => void
  resetFilters: () => void
  search: string
  setSearch: (search: string) => void
  live: boolean
  setLive: (live: boolean) => void
  selectedId: string | null
  setSelectedId: (id: string | null) => void
  selectedEntry: LogEntry | null
  selectedIndex: number
  selectPrevious: () => void
  selectNext: () => void
  isLoading: boolean
  isFetching: boolean
  error: ReactNode
  columns: readonly LogColumn[]
  hasActiveFilters: boolean
  onRefresh?: () => void
  onExport?: (entries: readonly LogEntry[]) => void
  hasMore: boolean
  isFetchingMore: boolean
  loadMoreError: ReactNode
  onLoadMore?: () => void
  renderDetail?: (entry: LogEntry) => ReactNode
  renderDetailTitle?: (entry: LogEntry) => ReactNode
  renderDetailBadge?: (entry: LogEntry) => ReactNode
  linkComponent?: ElementType
  liveAvailable: boolean
  liveStatus?: LogsLiveStatus
  labels: LogsLabels
}
