'use client'

import type { LogsUrlStateProps, UseLogsUrlStateOptions } from '../hooks/use-logs-url-state'
import type { LogTimeRange } from '../types'
import { useCallback, useSyncExternalStore } from 'react'
import {
  getLocationSearch,
  getServerSearch,
  setWindowSearchParams,
  subscribeToLocation,
  useLogsUrlState,
} from '../hooks/use-logs-url-state'
import { MAX_AUDIT_CEL_LENGTH } from './audit-logs/model'

/** The last 24 hours as a default range: a preset, so it slides with the clock and stays out of the URL. */
export const LAST_24_HOURS: LogTimeRange = { from: '', to: '', preset: 'last-24h' }

/**
 * `useLogsUrlState` with events' default range, the last 24 hours. The
 * filters are the sidebar's (`filter=type:Warning&filter=reason:BackOff`).
 */
export function useEventsUrlState(options: UseLogsUrlStateOptions = {}): LogsUrlStateProps {
  return useLogsUrlState({ defaultTimeRange: LAST_24_HOURS, ...options })
}

export interface AuditLogsUrlStateProps extends LogsUrlStateProps {
  /** The free-form CEL filter (`cel=`). */
  cel: string
  onCelChange: (cel: string) => void
}

/**
 * `useLogsUrlState` with audit logs' default range (the last 24 hours) and
 * the free-form CEL filter as `cel=` (dropped when longer than
 * `MAX_AUDIT_CEL_LENGTH`). Pass `cel` and `onCelChange` to
 * `useAuditLogs` and `AuditLogs.CelFilter`; spread the rest onto `Logs.Root`.
 */
export function useAuditLogsUrlState(options: UseLogsUrlStateOptions = {}): AuditLogsUrlStateProps {
  const view = useLogsUrlState({ defaultTimeRange: LAST_24_HOURS, ...options })
  const { searchParams, setSearchParams, prefix = '', history = 'replace' } = options
  const locationSearch = useSyncExternalStore(subscribeToLocation, getLocationSearch, getServerSearch)
  const key = `${prefix}cel`
  const raw = (searchParams ?? new URLSearchParams(locationSearch)).get(key) ?? ''
  const cel = raw.length <= MAX_AUDIT_CEL_LENGTH ? raw : ''
  const write = setSearchParams ?? setWindowSearchParams
  const onCelChange = useCallback((next: string) => {
    write((prev) => {
      const params = new URLSearchParams(prev)
      if (next)
        params.set(key, next)
      else
        params.delete(key)
      return params
    }, { replace: history !== 'push' })
  }, [write, key, history])
  return { ...view, cel, onCelChange }
}
