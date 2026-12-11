'use client'

import type { ReactNode } from 'react'
import type { ActivityFilterControl } from './types'
import { Layers, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Icon } from '../../../icons/icon-wrapper'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '../../dropdown'
import { InputWithAddons } from '../../input-with-addons'
import { useActivity } from './context'
import { ActivityActiveFilters, ActivityFilterControls, ActivityTimeRange } from './filters'
import { ActivityLiveToggle } from './live'

const SEARCH_DEBOUNCE_MS = 300

/**
 * Full-text search over summaries (server-side). Writes `filters.search`
 * after a short pause; Escape or × clears it at once.
 */
export function ActivitySearch({
  placeholder = 'Search activity',
  className,
}: {
  placeholder?: string
  className?: string
}) {
  const { search, setSearch } = useActivity()
  // What the reader has typed but not yet sent; null when in sync. Outside
  // changes (Clear all, back / forward) show through unless typing is pending.
  const [draft, setDraft] = useState<string | null>(null)
  if (draft !== null && draft === search)
    setDraft(null)
  const value = draft ?? search

  useEffect(() => {
    if (draft === null)
      return
    const timer = setTimeout(setSearch, SEARCH_DEBOUNCE_MS, draft)
    return () => clearTimeout(timer)
  }, [draft, setSearch])

  const clear = () => {
    setDraft(null)
    setSearch('')
  }

  return (
    // Narrow, the search takes a line of its own and the controls share the next.
    <div className={cn('min-w-44 flex-[1_1_100%] @lg/activity:flex-[1_1_14rem] @xl/activity:max-w-80', className)} data-slot="activity-search">
      <InputWithAddons
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault()
            clear()
          }
        }}
        // 36px, like the buttons beside it and other datum-ui toolbars, with
        // the icon and the clear button inset to match. The placeholder inherits the
        // input's size: phones force inputs to 16px (no focus zoom), and a
        // smaller placeholder would sit on that larger baseline, low.
        containerClassName="h-9 bg-transparent [&>div:first-child]:pl-3 [&>div:last-child]:pr-1.5"
        className="text-foreground placeholder:text-muted-foreground h-full bg-transparent text-xs md:text-xs [&::-webkit-search-cancel-button]:hidden"
        leading={<Icon icon={Search} size={14} className="text-muted-foreground" aria-hidden />}
        trailing={value
          ? (
              <Button
                type="quaternary"
                theme="borderless"
                size="icon"
                aria-label="Clear search"
                onClick={clear}
                className="text-muted-foreground hover:text-foreground size-5 p-0 hover:bg-transparent"
              >
                <Icon icon={X} size={14} aria-hidden />
              </Button>
            )
          : undefined}
      />
    </div>
  )
}

/** Toggles grouping rows by resource within each day (a quiet button, for custom toolbars). */
export function ActivityGroupToggle({ className }: { className?: string }) {
  const { groupByResource, setGroupByResource } = useActivity()
  return (
    <button
      type="button"
      aria-pressed={groupByResource}
      onClick={() => setGroupByResource(!groupByResource)}
      className={cn(
        'text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs whitespace-nowrap transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none',
        groupByResource && 'text-foreground',
        className,
      )}
      data-slot="activity-group-toggle"
    >
      <Icon icon={Layers} size={14} aria-hidden />
      Group by resource
    </button>
  )
}

export interface ActivityDisplayOptionsProps {
  /**
   * Offer "Show system activity". Default true; it is always left out when
   * the change source is locked.
   */
  systemActivity?: boolean
  className?: string
}

/**
 * The display options menu (an icon button): "Group by resource" and "Show
 * system activity". The second is the other side of the default "Hide system
 * activity" filter: on shows every change, off only those made by people.
 */
export function ActivityDisplayOptions({ systemActivity = true, className }: ActivityDisplayOptionsProps) {
  const { groupByResource, setGroupByResource, filters, setFilters, lockedFilters } = useActivity()
  const offerSystem = systemActivity && lockedFilters?.changeSource === undefined
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="secondary"
          theme="borderless"
          size="small"
          aria-label="Display options"
          className={cn('text-muted-foreground hover:text-foreground', className)}
          icon={<Icon icon={SlidersHorizontal} size={14} aria-hidden />}
          data-slot="activity-display-options"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuCheckboxItem checked={groupByResource} onCheckedChange={checked => setGroupByResource(checked === true)}>
          Group by resource
        </DropdownMenuCheckboxItem>
        {offerSystem && (
          <DropdownMenuCheckboxItem
            checked={filters.changeSource !== 'human'}
            onCheckedChange={checked => setFilters(current => ({ ...current, changeSource: checked === true ? 'all' : 'human' }))}
          >
            Show system activity
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface ActivityToolbarProps {
  /**
   * Attributes the Filter button offers (see `Activity.Filters`). Leaving
   * out `changeSource` also drops "Show system activity" from the display
   * options.
   */
  controls?: readonly ActivityFilterControl[]
  /** Default true. */
  search?: boolean
  /** Default true. */
  timeRange?: boolean
  /** The display options menu ("Group by resource", "Show system activity"). Default true. */
  displayOptions?: boolean
  /** The live indicator. Default true. */
  liveToggle?: boolean
  /** Extra controls, placed after the Filter button. */
  children?: ReactNode
  className?: string
}

/**
 * One row, then chips only while something is filtered:
 *
 *   [search] [Filter 2 ×]                     ● Live   [Last 7 days ▾]  [⚙]
 *   Actor Alice ×   Hide system activity ×   Clear filters
 */
export function ActivityToolbar({
  controls,
  search = true,
  timeRange = true,
  displayOptions = true,
  liveToggle = true,
  children,
  className,
}: ActivityToolbarProps) {
  return (
    // Its own container: the search's width follows the toolbar's, not the window's.
    <div className={cn('@container/activity flex flex-col gap-2', className)} data-slot="activity-toolbar">
      <div className="flex flex-wrap items-center gap-2">
        {search && <ActivitySearch />}
        <ActivityFilterControls controls={controls} />
        {children}
        {(timeRange || displayOptions || liveToggle) && (
          <div className="ml-auto flex items-center gap-1">
            {liveToggle && <ActivityLiveToggle />}
            {timeRange && <ActivityTimeRange />}
            {displayOptions && <ActivityDisplayOptions systemActivity={!controls || controls.includes('changeSource')} />}
          </div>
        )}
      </div>
      <ActivityActiveFilters />
    </div>
  )
}
