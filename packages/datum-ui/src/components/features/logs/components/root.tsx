'use client'

import type { LogFacet, LogHistogramBucket, LogsLabels, LogsRootProps } from '../types'
import { useCallback, useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { useControllableState } from '../../../base/hooks'
import { LogsContext } from '../hooks/use-logs'
import { DEFAULT_LOG_COLUMNS, DEFAULT_LOGS_LABELS } from '../utils/constants'
import { facetsFromEntries } from '../utils/facets'
import { histogramFromEntries } from '../utils/histogram'
import { filtersAreActive, lastThirtyMinutes } from '../utils/time-range'
import { resolveLogColumns } from './columns'

/** Return the previous array while its items are shallow-equal to the new one. */
function useShallowArray<T>(next: readonly T[]): readonly T[] {
  const ref = useRef(next)
  const prev = ref.current
  const same = prev === next
    || (prev.length === next.length && prev.every((item, index) => item === next[index]))
  if (!same)
    ref.current = next
  return same ? prev : next
}

/** Content signature for facets: names, values and counts. */
function facetsKey(facets: readonly LogFacet[]): string {
  return facets
    .map(facet => `${facet.name}=${facet.options.map(option => `${option.value}:${option.count ?? ''}`).join(',')}`)
    .join('|')
}

export function LogsRoot({
  entries,
  facets,
  histogram,
  timeRange,
  defaultTimeRange,
  filters,
  defaultFilters,
  search,
  defaultSearch = '',
  live,
  defaultLive = false,
  selectedId,
  defaultSelectedId = null,
  isLoading = false,
  isFetching = false,
  error,
  columns = DEFAULT_LOG_COLUMNS,
  onTimeRangeChange,
  onFiltersChange,
  onSearchChange,
  onLiveChange,
  onSelectedIdChange,
  onRefresh,
  onExport,
  hasMore = false,
  isFetchingMore = false,
  loadMoreError,
  onLoadMore,
  renderDetail,
  renderDetailTitle,
  renderDetailBadge,
  linkComponent,
  liveAvailable = true,
  liveStatus,
  labels: labelOverrides,
  className,
  children,
}: LogsRootProps) {
  const [currentTimeRange, setTimeRange] = useControllableState(timeRange, defaultTimeRange ?? lastThirtyMinutes(), onTimeRangeChange)
  const [currentFilters, setFilters] = useControllableState(filters, defaultFilters ?? {}, onFiltersChange)
  const [currentSearch, setSearch] = useControllableState(search, defaultSearch, onSearchChange)
  const [currentLive, setLive] = useControllableState(live, defaultLive, onLiveChange)
  const [currentSelectedId, setSelectedId] = useControllableState(selectedId, defaultSelectedId, onSelectedIdChange)

  const latestFacets = useMemo(
    () => facets ?? facetsFromEntries(entries),
    [facets, entries],
  )
  // While a request is in flight, keep the last facets that had options. A
  // host that derives facets from rows, or drops them while its facet query
  // reloads, would otherwise blank the filters on every click. Stored as state
  // and updated during render (React's "previous value" pattern), keyed on
  // content so an inline `facets` array doesn't update it on every render.
  const latestKey = useMemo(() => facetsKey(latestFacets), [latestFacets])
  const [lastFacets, setLastFacets] = useState({ key: latestKey, facets: latestFacets })
  if (latestFacets.length > 0 && latestKey !== lastFacets.key)
    setLastFacets({ key: latestKey, facets: latestFacets })
  const resolvedFacets = latestFacets.length === 0 && (isLoading || isFetching)
    ? lastFacets.facets
    : latestFacets
  // Bucketing every entry is only worth it when something reads the
  // histogram (the timeline), so it is computed on first read and cached.
  const getHistogram = useMemo(() => {
    let cached: readonly LogHistogramBucket[] | undefined
    return () => (cached ??= histogram ?? histogramFromEntries(entries, currentTimeRange))
  }, [histogram, entries, currentTimeRange])
  // Hosts routinely pass an inline `columns` array, so key the memo on the
  // items rather than the array identity.
  const stableColumns = useShallowArray(columns)
  const resolvedColumns = useMemo(
    () => resolveLogColumns(stableColumns),
    [stableColumns],
  )

  // Keyed on content, so an inline `labels` object doesn't re-render every row.
  const labelsKey = labelOverrides ? JSON.stringify(labelOverrides) : ''
  const labels = useMemo<LogsLabels>(
    () => (labelsKey ? { ...DEFAULT_LOGS_LABELS, ...(JSON.parse(labelsKey) as Partial<LogsLabels>) } : DEFAULT_LOGS_LABELS),
    [labelsKey],
  )

  const selectedIndex = useMemo(
    () => entries.findIndex(entry => entry.id === currentSelectedId),
    [entries, currentSelectedId],
  )
  const selectedEntry = selectedIndex >= 0 ? entries[selectedIndex] ?? null : null

  const toggleFilterValue = useCallback((name: string, value: string) => {
    const current = currentFilters[name] ?? []
    const nextValues = current.includes(value)
      ? current.filter(item => item !== value)
      : [...current, value]
    const next = { ...currentFilters }
    if (nextValues.length === 0)
      delete next[name]
    else
      next[name] = nextValues
    setFilters(next)
  }, [currentFilters, setFilters])

  const resetFilters = useCallback(() => {
    setFilters({})
  }, [setFilters])

  const selectPrevious = useCallback(() => {
    if (entries.length === 0)
      return
    if (selectedIndex <= 0)
      setSelectedId(entries[0]!.id)
    else
      setSelectedId(entries[selectedIndex - 1]!.id)
  }, [entries, selectedIndex, setSelectedId])

  const selectNext = useCallback(() => {
    if (entries.length === 0)
      return
    if (selectedIndex < 0)
      setSelectedId(entries[0]!.id)
    else if (selectedIndex < entries.length - 1)
      setSelectedId(entries[selectedIndex + 1]!.id)
  }, [entries, selectedIndex, setSelectedId])

  const value = useMemo(() => ({
    entries,
    facets: resolvedFacets,
    get histogram() {
      return getHistogram()
    },
    timeRange: currentTimeRange,
    setTimeRange,
    filters: currentFilters,
    setFilters,
    toggleFilterValue,
    resetFilters,
    search: currentSearch,
    setSearch,
    live: currentLive,
    setLive,
    selectedId: currentSelectedId,
    setSelectedId,
    selectedEntry,
    selectedIndex,
    selectPrevious,
    selectNext,
    isLoading,
    isFetching,
    error,
    columns: resolvedColumns,
    hasActiveFilters: filtersAreActive(currentFilters),
    onRefresh,
    onExport,
    hasMore,
    isFetchingMore,
    loadMoreError,
    onLoadMore,
    renderDetail,
    renderDetailTitle,
    renderDetailBadge,
    linkComponent,
    liveAvailable,
    liveStatus,
    labels,
  }), [
    entries,
    resolvedFacets,
    getHistogram,
    currentTimeRange,
    setTimeRange,
    currentFilters,
    setFilters,
    toggleFilterValue,
    resetFilters,
    currentSearch,
    setSearch,
    currentLive,
    setLive,
    currentSelectedId,
    setSelectedId,
    selectedEntry,
    selectedIndex,
    selectPrevious,
    selectNext,
    isLoading,
    isFetching,
    error,
    resolvedColumns,
    onRefresh,
    onExport,
    hasMore,
    isFetchingMore,
    loadMoreError,
    onLoadMore,
    renderDetail,
    renderDetailTitle,
    renderDetailBadge,
    linkComponent,
    liveAvailable,
    liveStatus,
    labels,
  ])

  return (
    <LogsContext value={value}>
      <div data-slot="logs-root" className={cn('flex h-full min-h-0 w-full flex-col', className)}>
        {children}
      </div>
    </LogsContext>
  )
}
