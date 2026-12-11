'use client'

import type { CSSProperties } from 'react'
import type { LogFacet, LogTimeRange } from '../types'
import { ChevronDown, Clock, ListFilter } from 'lucide-react'
import { cn } from '../../../../utils/cn'
import { Checkbox } from '../../../base/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../../base/collapsible'
import { Skeleton } from '../../../base/skeleton'
import { Icon } from '../../../icons/icon-wrapper'
import { DateTimeRangePicker } from '../../picker/wrappers/date-time-range-picker'
import { useLogs } from '../hooks/use-logs'
import { LOG_TIME_PRESETS, logTimeRangeLabel } from '../utils/time-range'

export function LogsFilterGroup({
  facet,
  defaultOpen,
}: {
  facet: LogFacet
  defaultOpen?: boolean
}) {
  const { filters, setFilters, toggleFilterValue } = useLogs()
  const selected = filters[facet.name] ?? []
  // A ticked value stays listed even when the facet data no longer has it
  // (e.g. the host derived facets from rows already narrowed by this filter),
  // so it can always be unticked.
  const known = new Set(facet.options.map(option => option.value))
  const options = [
    ...facet.options,
    ...selected.filter(value => !known.has(value)).map(value => ({ value, count: undefined })),
  ]
  const clear = () => {
    const next = { ...filters }
    delete next[facet.name]
    setFilters(next)
  }

  return (
    <Collapsible
      defaultOpen={defaultOpen}
      data-slot="logs-filter-group"
      className="group/facet border-border flex flex-col border-b px-4 py-3"
    >
      <div className="flex min-h-5 items-center gap-2">
        <CollapsibleTrigger className="text-foreground focus-visible:ring-ring min-w-0 flex-1 truncate rounded-sm text-left text-sm font-medium outline-none focus-visible:ring-2">
          {facet.label}
        </CollapsibleTrigger>
        {selected.length > 0 && (
          <>
            <span className="text-muted-foreground text-xs tabular-nums">{selected.length}</span>
            <button
              type="button"
              aria-label={`Clear ${facet.label} filter`}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-xs transition-colors outline-none focus-visible:ring-2"
              onClick={clear}
            >
              Clear
            </button>
          </>
        )}
        {/* A second, mouse-only target for the chevron; the label is the keyboard one. */}
        <CollapsibleTrigger tabIndex={-1} aria-hidden className="text-muted-foreground shrink-0">
          <Icon icon={ChevronDown} size={16} className="transition-transform group-data-[state=open]/facet:rotate-180 motion-reduce:transition-none" />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <ul className="-mx-2 mt-2 flex max-h-60 flex-col overflow-y-auto">
          {options.map((option) => {
            const checked = selected.includes(option.value)
            return (
              <li key={option.value}>
                <label
                  className={cn(
                    'hover:bg-muted/50 hover:text-foreground flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors',
                    checked ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleFilterValue(facet.name, option.value)}
                    aria-label={option.value}
                    className="shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate" title={option.value}>{option.value}</span>
                  {option.count !== undefined && (
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{option.count}</span>
                  )}
                </label>
              </li>
            )
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function isLogTimeRange(value: unknown): value is LogTimeRange {
  return typeof value === 'object'
    && value !== null
    && typeof (value as LogTimeRange).from === 'string'
    && typeof (value as LogTimeRange).to === 'string'
}

export function LogsTimeRangeFilter({ className }: { className?: string }) {
  const { timeRange, setTimeRange } = useLogs()

  return (
    <div data-slot="logs-time-range" className={cn('border-border flex flex-col gap-2 border-b px-4 py-3', className)}>
      <div className="text-foreground flex min-h-5 items-center text-sm font-medium">Time range</div>
      <DateTimeRangePicker
        value={timeRange}
        onChange={(next) => {
          if (!next)
            return
          const preset = (next as LogTimeRange).preset
          setTimeRange(preset ? { from: next.from, to: next.to, preset } : { from: next.from, to: next.to })
        }}
        presets={LOG_TIME_PRESETS}
        triggerLabel={value => isLogTimeRange(value) ? logTimeRangeLabel(value) : 'Select range'}
        icon={<Icon icon={Clock} className="text-muted-foreground shrink-0" />}
        placeholder="Select range"
        clearable={false}
        disableFuture
        hideTimezone
        numberOfMonths={1}
        className="w-full"
        triggerClassName="w-full justify-start text-xs"
        popoverClassName="w-auto"
        sheetTitle="Select time range"
      />
    </div>
  )
}

const FILTER_LABEL_CHS = [6, 11, 4] as const
const FILTER_VALUE_CHS = [3, 8, 14, 6, 20, 11, 4, 16] as const

function LogsFiltersSkeleton() {
  return (
    <div data-slot="logs-filters-skeleton" className="flex flex-col" aria-hidden>
      {Array.from({ length: 3 }, (_, group) => (
        <div key={group} className="border-border flex flex-col gap-2 border-b px-4 py-3">
          <div className="flex h-5 items-center justify-between">
            <Skeleton
              className="h-3 rounded-sm"
              style={{ width: `${FILTER_LABEL_CHS[group] ?? 8}ch` }}
            />
            <Skeleton className="size-4 shrink-0 rounded-sm" />
          </div>
          <ul className="-mx-2 flex flex-col">
            {Array.from({ length: 4 }, (_, row) => (
              <li key={row} className="flex h-7 items-center gap-2 px-2">
                <Skeleton className="size-4 shrink-0 rounded-[4px]" />
                <Skeleton
                  className="h-3 max-w-full rounded-sm"
                  style={{ width: `${FILTER_VALUE_CHS[(group * 4 + row) % FILTER_VALUE_CHS.length]}ch` }}
                />
                <Skeleton className="ml-auto h-3 w-[2ch] rounded-sm" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export function LogsFilters({ className, style }: { className?: string, style?: CSSProperties }) {
  const { facets, filters, hasActiveFilters, resetFilters, isLoading } = useLogs()
  const showFacetSkeleton = isLoading && facets.length === 0
  const activeCount = Object.values(filters).filter(values => values.length > 0).length

  return (
    <aside
      data-slot="logs-filters"
      aria-label="Filters"
      className={cn('bg-background flex h-full min-h-0 w-60 shrink-0 flex-col border-r', className)}
      style={style}
    >
      {/* h-10 with its border, like the toolbar beside it, so the two lines meet. */}
      <div className="border-border flex h-10 shrink-0 items-center justify-between gap-2 border-b px-4">
        <div className="text-foreground flex items-center gap-2">
          <Icon icon={ListFilter} size={16} aria-hidden />
          <h2 className="text-sm font-medium">Filters</h2>
        </div>
        {hasActiveFilters && (
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs tabular-nums">{activeCount}</span>
            <button
              type="button"
              aria-label="Clear all filters"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-xs transition-colors outline-none focus-visible:ring-2"
              onClick={resetFilters}
            >
              Clear
            </button>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <LogsTimeRangeFilter />
        {showFacetSkeleton
          ? <LogsFiltersSkeleton />
          : facets.map(facet => (
              // Every group starts open, so all options are visible at once
              // and the loaded list matches the skeleton (no collapse on load).
              <LogsFilterGroup key={facet.name} facet={facet} defaultOpen />
            ))}
      </div>
    </aside>
  )
}
