import type { ReactNode } from 'react'
import type { LogColumnSpec, LogEntry, LogFacet, LogsLabels, LogsLiveStatus } from '../../types'
import type { SourceWatchStatus } from './use-source-watch'
import { isActivityForbidden } from '../../../activity/client/errors'

/**
 * What a data-source hook hands `Logs.Root`: the rows and their state, the
 * columns and detail renderers for them, paging, and the live toggle's state.
 * Spread it next to the view state (`useLogsUrlState()` or your own).
 */
export interface LogsSourceProps {
  entries: LogEntry[]
  facets: LogFacet[]
  isLoading: boolean
  isFetching: boolean
  error: ReactNode
  hasMore: boolean
  isFetchingMore: boolean
  loadMoreError: ReactNode
  onLoadMore: () => void
  onRefresh: () => void
  columns: LogColumnSpec[]
  renderDetail: (entry: LogEntry) => ReactNode
  renderDetailTitle: (entry: LogEntry) => ReactNode
  renderDetailBadge: (entry: LogEntry) => ReactNode
  liveAvailable: boolean
  liveStatus: LogsLiveStatus | undefined
  labels: Partial<LogsLabels>
}

/** An error as the explorer shows it: a permission problem in words, anything else by its message. */
export function sourceErrorMessage(error: Error | null, noun: string): ReactNode {
  if (!error)
    return undefined
  if (isActivityForbidden(error))
    return `You don't have permission to view ${noun} here.`
  return error.message || `Couldn't load ${noun}.`
}

/** The toggle's status for a watch state (`off` and `unavailable` have none). */
export function toLiveStatus(status: SourceWatchStatus): LogsLiveStatus | undefined {
  return status === 'off' || status === 'unavailable' ? undefined : status
}
