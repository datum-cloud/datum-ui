'use client'

import type { ReactNode, RefObject } from 'react'
import { ChevronLeft, ListFilter, SlidersHorizontal } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useBreakpoint } from '../../../../hooks/use-breakpoint'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { useControllableState } from '../../../base/hooks'
import { Sheet } from '../../../base/sheet'
import { Icon } from '../../../icons/icon-wrapper'
import { LOGS_FILTERS_WIDTH } from '../utils/constants'
import { LogsDetail } from './detail'
import { LogsFilters } from './filters'
import { LogsTable } from './table'
import { LogsTimeline } from './timeline'
import { LogsToolbar } from './toolbar'

export type LogsExplorerLayout = 'auto' | 'fill'

export interface LogsExplorerProps {
  /**
   * The volume histogram between the toolbar and the table. Default true.
   * Turn it off for a source that pages through results without server-side
   * counts: bucketing only the loaded rows would draw an empty window before
   * the oldest loaded row.
   */
  timeline?: boolean
  /** Extra controls in the toolbar, after the search. */
  toolbar?: ReactNode
  /**
   * How the explorer takes its height.
   *
   * - `auto` (default): fills a bounded layout, and on a page that scrolls is
   *   never taller than the viewport below its top, so the table scrolls (and
   *   renders only the rows in view) inside it.
   * - `fill`: fills its parent's height and width, with no viewport cap. For
   *   a host that gives the explorer a bounded area (a page body pinned to the
   *   viewport, a flex child with `min-h-0`); the sidebar and the table each
   *   scroll inside it.
   */
  layout?: LogsExplorerLayout
  /** The filter sidebar's hidden state (desktop). Pair with `onFiltersCollapsedChange`. */
  filtersCollapsed?: boolean
  /** Hidden state the sidebar starts with when uncontrolled. Default false (shown). */
  defaultFiltersCollapsed?: boolean
  /** Called when the reader shows or hides the filter sidebar. */
  onFiltersCollapsedChange?: (collapsed: boolean) => void
  /**
   * Classes for the explorer. With `layout="auto"`, pass a height
   * (`h-[600px]`) or a `max-h-*` to size it yourself.
   */
  className?: string
}

/**
 * Keeps `--logs-explorer-top` at the element's distance from the top of the
 * page, so a `max-height` can fill the viewport below it.
 */
function useViewportTop(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !enabled)
      return
    let frame = 0
    const update = () => {
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY))
      const value = `${top}px`
      if (el.style.getPropertyValue('--logs-explorer-top') !== value)
        el.style.setProperty('--logs-explorer-top', value)
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('resize', schedule)
    // Content above the explorer can load after it mounts and push it down.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(document.body)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      el.style.removeProperty('--logs-explorer-top')
    }
  }, [ref, enabled])
}

const TOGGLE_SIZE = 24

export function LogsExplorer({
  timeline = true,
  toolbar,
  layout = 'auto',
  filtersCollapsed,
  defaultFiltersCollapsed = false,
  onFiltersCollapsedChange,
  className,
}: LogsExplorerProps) {
  const breakpoint = useBreakpoint()
  const isDesktop = breakpoint === 'desktop'
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [collapsed, setCollapsed] = useControllableState(filtersCollapsed, defaultFiltersCollapsed, onFiltersCollapsedChange)
  const ref = useRef<HTMLDivElement>(null)
  const fill = layout === 'fill'
  useViewportTop(ref, !fill)

  // The hide and show buttons swap places; when one was used, focus follows
  // to the other so the keyboard isn't dropped to the page.
  const railId = useId()
  const hideRef = useRef<HTMLButtonElement>(null)
  const showRef = useRef<HTMLButtonElement>(null)
  const moveFocusRef = useRef(false)
  useEffect(() => {
    if (!moveFocusRef.current)
      return
    moveFocusRef.current = false
    ;(collapsed ? showRef : hideRef).current?.focus()
  }, [collapsed])
  const toggleFilters = (next: boolean) => {
    moveFocusRef.current = true
    setCollapsed(next)
  }

  const showFiltersButton = isDesktop && collapsed && (
    <button
      ref={showRef}
      type="button"
      aria-label="Show filters"
      title="Show filters"
      aria-expanded={false}
      aria-controls={railId}
      data-slot="logs-filters-show"
      onClick={() => toggleFilters(false)}
      className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex size-7 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2"
    >
      <Icon icon={ListFilter} size={16} aria-hidden />
    </button>
  )

  return (
    <div
      ref={ref}
      data-slot="logs-explorer"
      data-layout={layout}
      className={cn(
        'relative flex min-h-0 flex-1 overflow-hidden',
        fill
          ? 'h-full w-full'
          // Never taller than the viewport below it (and not under 24rem), so
          // the table has a bounded height to scroll and virtualise in.
          : 'max-h-[max(24rem,calc(100dvh-var(--logs-explorer-top,0px)))]',
        className,
      )}
    >
      {isDesktop
        ? (
            <>
              {/* The rail animates its width; the sidebar inside keeps its own,
                  so its content doesn't reflow while it slides. */}
              <div
                id={railId}
                data-slot="logs-filters-rail"
                data-state={collapsed ? 'closed' : 'open'}
                inert={collapsed}
                className="h-full shrink-0 overflow-hidden transition-[width] duration-200 motion-reduce:transition-none"
                style={{ width: collapsed ? 0 : LOGS_FILTERS_WIDTH }}
              >
                <LogsFilters style={{ width: LOGS_FILTERS_WIDTH }} />
              </div>
              {!collapsed && (
                // Straddles the sidebar's edge where it meets the toolbar line.
                <button
                  ref={hideRef}
                  type="button"
                  aria-label="Hide filters"
                  title="Hide filters"
                  aria-expanded
                  aria-controls={railId}
                  data-slot="logs-filters-hide"
                  onClick={() => toggleFilters(true)}
                  className="border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring absolute z-30 flex items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-2"
                  style={{
                    width: TOGGLE_SIZE,
                    height: TOGGLE_SIZE,
                    top: 40 - TOGGLE_SIZE / 2,
                    left: LOGS_FILTERS_WIDTH - TOGGLE_SIZE / 2,
                  }}
                >
                  <Icon icon={ChevronLeft} size={14} aria-hidden />
                </button>
              )}
            </>
          )
        : (
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <Sheet.Content side="left" className="w-72 p-0 sm:max-w-72">
                <Sheet.Title className="sr-only">Filters</Sheet.Title>
                <Sheet.Description className="sr-only">Log filters</Sheet.Description>
                <LogsFilters className="w-full border-r-0 [&>div:first-child]:pr-12" />
              </Sheet.Content>
            </Sheet>
          )}

      <div className="flex min-w-0 flex-1 flex-col">
        <LogsToolbar leading={showFiltersButton || undefined}>
          {toolbar}
          {!isDesktop && (
            <Button
              type="secondary"
              theme="outline"
              size="xs"
              onClick={() => setFiltersOpen(true)}
            >
              <Icon icon={SlidersHorizontal} />
              Filters
            </Button>
          )}
        </LogsToolbar>
        {timeline && <LogsTimeline />}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <LogsTable />
          {isDesktop && <LogsDetail />}
        </div>
      </div>

      {!isDesktop && <LogsDetail />}
    </div>
  )
}
