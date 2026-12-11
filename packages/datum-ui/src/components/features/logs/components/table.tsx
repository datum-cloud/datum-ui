'use client'

import type { Rect, Virtualizer } from '@tanstack/react-virtual'
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react'
import type { LogColumn, LogColumnCellContext, LogEntry } from '../types'
import {
  defaultRangeExtractor,
  measureElement as measureRowElement,
  observeElementRect,
  useVirtualizer,
} from '@tanstack/react-virtual'
import { Inbox, RefreshCw, TriangleAlert } from 'lucide-react'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useLatestRef } from '../../../../hooks/use-latest-ref'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../base/table'
import { Icon } from '../../../icons/icon-wrapper'
import { useLogs } from '../hooks/use-logs'
import { logLineDisplay } from '../utils/parse-log-line'
import {
  columnCellClass,
  columnHeadClass,
  columnHeader,
  columnSize,
  columnSkeleton,
  columnWidthStyle,
} from './columns'
import { LogsLoadMore } from './load-more'

const SKELETON_ROWS = 12

/** A row before it is measured: one line of text-sm, `py-2` and the border. */
const ROW_ESTIMATE = 37
/** Rows kept rendered past each edge of the view. */
const OVERSCAN = 10
/** Scrolled less than this from the top counts as "at the top": new rows show instead of being held off-screen. */
const TOP_THRESHOLD = 1

const cellContexts = new WeakMap<LogEntry, LogColumnCellContext>()

/**
 * What a column's `cell` receives for an entry. The line is parsed once per
 * entry object, not on every render or page, so keep entries immutable.
 */
function cellContext(entry: LogEntry): LogColumnCellContext {
  let ctx = cellContexts.get(entry)
  if (!ctx) {
    const { parsed, path, message } = logLineDisplay(entry.line, entry.labels)
    ctx = { entry, parsed, path, message }
    cellContexts.set(entry, ctx)
  }
  return ctx
}

/**
 * The scroller's size, or one viewport tall while it has none (not laid out
 * yet, inside `display: none`, or a DOM without layout). The table then
 * renders a screenful of rows, never every row.
 */
function observeScrollerRect(instance: Virtualizer<HTMLDivElement, HTMLTableRowElement>, cb: (rect: Rect) => void) {
  return observeElementRect(instance, (rect) => {
    const fallback = typeof window === 'undefined' ? 800 : window.innerHeight
    cb(rect.height > 0 ? rect : { width: rect.width, height: fallback })
  })
}

/** A row with no layout measures 0; keep its estimate so the window doesn't grow to every row. */
function measureRow(
  element: HTMLTableRowElement,
  entry: ResizeObserverEntry | undefined,
  instance: Virtualizer<HTMLDivElement, HTMLTableRowElement>,
): number {
  const size = measureRowElement(element, entry, instance)
  return size > 0 ? size : ROW_ESTIMATE
}

/** Centred message shared by the empty and error states. */
function LogsTableState({
  icon,
  title,
  description,
  action,
  slot,
  role,
  tone = 'muted',
}: {
  icon: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  slot: string
  role?: 'alert'
  tone?: 'muted' | 'destructive'
}) {
  // Rendered after the table (not as a row) so it can take the remaining
  // scroller height and sit in the middle of the log view.
  return (
    <div className="flex min-h-48 flex-1 items-center justify-center px-4 py-8 text-center">
      <div
        role={role}
        data-slot={slot}
        className="flex max-w-md flex-col items-center gap-2"
      >
        <span
          className={cn(
            'flex size-9 items-center justify-center rounded-full border',
            tone === 'destructive'
              ? 'border-destructive/20 bg-destructive/10 text-destructive'
              : 'border-border bg-muted text-muted-foreground',
          )}
        >
          {icon}
        </span>
        <p className="text-foreground text-sm font-medium">{title}</p>
        {description && (
          <p className="text-muted-foreground text-xs">{description}</p>
        )}
        {action && <div className="mt-1.5">{action}</div>}
      </div>
    </div>
  )
}

/**
 * Cell and header classes, as in DataTable's compact density (the staff
 * portal's list tables): a 36px header in small caps on the table header
 * surface, `px-4 py-2` text-sm cells, borders on the cells (the table is
 * `border-separate`, so the sticky header keeps its line) and a divider
 * between columns.
 */
const CELL_CLASS = 'border-border border-r border-b px-4 py-2 text-sm last:border-r-0'
const HEAD_CELL_CLASS = cn(
  'border-border bg-table-header-background h-9 border-r border-b px-4 last:border-r-0',
  'text-table-header-foreground text-xs leading-4 font-normal tracking-normal uppercase',
)

function LogCell({ column, children }: { column: LogColumn, children: ReactNode }) {
  return (
    <TableCell
      className={cn(CELL_CLASS, columnCellClass(column), column.className)}
      style={columnWidthStyle(column)}
    >
      {children}
    </TableCell>
  )
}

interface LogRowProps {
  entry: LogEntry
  index: number
  columns: readonly LogColumn[]
  selected: boolean
  onToggle: (id: string) => void
  measureRef: (node: HTMLTableRowElement | null) => void
}

/**
 * One entry. Memoised, so selecting a row, a new page or a live arrival
 * re-renders only the rows whose props changed.
 */
const LogRow = memo(({ entry, index, columns, selected, onToggle, measureRef }: LogRowProps) => {
  const ctx = cellContext(entry)
  return (
    <TableRow
      ref={measureRef}
      data-index={index}
      aria-rowindex={index + 2}
      data-state={selected ? 'selected' : undefined}
      aria-selected={selected}
      className={cn(
        'hover:bg-muted/30 cursor-pointer border-0',
        'data-[state=selected]:bg-muted data-[state=selected]:hover:bg-muted',
      )}
      onClick={() => onToggle(entry.id)}
    >
      {columns.map(column => (
        <LogCell key={column.id} column={column}>
          {column.cell(ctx)}
        </LogCell>
      ))}
    </TableRow>
  )
})

/** Stands in for the rows that aren't rendered, so the scroll height is the whole list's. */
function SpacerRow({ height, colSpan }: { height: number, colSpan: number }) {
  return (
    <tr aria-hidden="true" data-slot="logs-table-spacer">
      <td colSpan={colSpan} style={{ height, padding: 0, border: 0 }} />
    </tr>
  )
}

export function LogsTable({ className }: { className?: string }) {
  const {
    entries,
    columns,
    selectedId,
    selectedIndex,
    setSelectedId,
    isLoading,
    isFetching,
    error,
    selectPrevious,
    selectNext,
    onRefresh,
    hasActiveFilters,
    resetFilters,
    search,
    setSearch,
    labels,
  } = useLogs()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLTableSectionElement>(null)
  const bodyRef = useRef<HTMLTableSectionElement>(null)

  // One state at a time: an error wins over skeletons; skeletons only while
  // there is nothing to show; the empty row only for a settled, clean result.
  const hasRows = entries.length > 0
  const showError = Boolean(error) && !hasRows
  const showErrorBanner = Boolean(error) && hasRows
  const showSkeleton = isLoading && !hasRows && !error
  const showEmpty = !isLoading && !hasRows && !error
  const retry = onRefresh && (
    <Button type="secondary" theme="outline" size="small" onClick={onRefresh}>
      <Icon icon={RefreshCw} size={14} />
      Retry
    </Button>
  )

  // Where the rows start in the scroller (under the header and any banner),
  // and how much of the view the sticky header covers.
  const [offsets, setOffsets] = useState({ margin: 0, header: 0 })
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const head = headRef.current
    const body = bodyRef.current
    if (!scroller || !head || !body)
      return
    const measure = () => {
      const margin = Math.max(0, Math.round(body.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop))
      const header = Math.round(head.getBoundingClientRect().height)
      setOffsets(prev => (prev.margin === margin && prev.header === header ? prev : { margin, header }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined')
      return
    const observer = new ResizeObserver(measure)
    observer.observe(head)
    return () => observer.disconnect()
  }, [showErrorBanner])

  // A row that holds focus (a link in a cell) stays rendered while it is
  // scrolled out of view, so focus isn't dropped to the page.
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const focusedIndex = focusedId === null ? -1 : entries.findIndex(entry => entry.id === focusedId)

  const getItemKey = useCallback((index: number) => entries[index]?.id ?? index, [entries])
  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const indexes = defaultRangeExtractor(range)
      if (focusedIndex < 0 || (focusedIndex >= indexes[0]! && focusedIndex <= indexes.at(-1)!))
        return indexes
      return [...indexes, focusedIndex].sort((a, b) => a - b)
    },
    [focusedIndex],
  )

  // Rows arriving at the top (Live) keep the rows on screen where they are,
  // the way a log tail behaves, unless the reader is already at the top.
  const virtualizerRef = useRef<Virtualizer<HTMLDivElement, HTMLTableRowElement> | null>(null)
  const atTop = (virtualizerRef.current?.scrollOffset ?? 0) < TOP_THRESHOLD
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
    count: entries.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: () => ROW_ESTIMATE,
    getItemKey,
    rangeExtractor,
    overscan: OVERSCAN,
    scrollMargin: offsets.margin,
    scrollPaddingStart: offsets.header,
    anchorTo: atTop ? 'start' : 'end',
    observeElementRect: observeScrollerRect,
    measureElement: measureRow,
  })
  virtualizerRef.current = virtualizer

  // Bring the selected row into view when the selection changes (keyboard,
  // the detail panel's arrows, a link that opens a row), but not when rows
  // move under an unchanged selection.
  const scrolledToRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (selectedId === null) {
      scrolledToRef.current = null
      return
    }
    if (selectedIndex < 0 || scrolledToRef.current === selectedId)
      return
    scrolledToRef.current = selectedId
    virtualizer.scrollToIndex(selectedIndex, { align: 'auto' })
  }, [selectedId, selectedIndex, virtualizer])

  const selectedIdRef = useLatestRef(selectedId)
  const setSelectedIdRef = useLatestRef(setSelectedId)
  const onToggle = useCallback((id: string) => {
    setSelectedIdRef.current(selectedIdRef.current === id ? null : id)
    scrollerRef.current?.focus({ preventScroll: true })
  }, [selectedIdRef, setSelectedIdRef])

  // Hug columns size to the rows on screen. Let them grow but not shrink as
  // rows scroll by, so the columns don't jitter; start over with new columns.
  const hugWidthsRef = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    hugWidthsRef.current = new Map()
    headRef.current?.querySelectorAll<HTMLElement>('th[data-hug]').forEach((th) => {
      th.style.minWidth = ''
    })
  }, [columns])
  useLayoutEffect(() => {
    if (!hasRows)
      return
    headRef.current?.querySelectorAll<HTMLElement>('th[data-hug]').forEach((th) => {
      const id = th.dataset.hug!
      const width = Math.ceil(th.getBoundingClientRect().width)
      const widest = hugWidthsRef.current.get(id) ?? 0
      if (width > widest) {
        hugWidthsRef.current.set(id, width)
        th.style.minWidth = `${width}px`
      }
    })
  })

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowDown' || event.key === 'j') {
      event.preventDefault()
      selectNext()
    }
    if (event.key === 'ArrowUp' || event.key === 'k') {
      event.preventDefault()
      selectPrevious()
    }
    if (event.key === 'Escape') {
      setSelectedId(null)
    }
  }

  function onBodyFocus(event: FocusEvent<HTMLTableSectionElement>) {
    const row = (event.target as Element).closest<HTMLElement>('tr[data-index]')
    const entry = row ? entries[Number(row.dataset.index)] : undefined
    setFocusedId(entry?.id ?? null)
  }

  function onBodyBlur(event: FocusEvent<HTMLTableSectionElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
      setFocusedId(null)
  }

  const colSpan = Math.max(columns.length, 1)
  const body: ReactNode[] = []
  if (hasRows) {
    const margin = offsets.margin
    let cursor = margin
    for (const item of virtualizer.getVirtualItems()) {
      const entry = entries[item.index]
      if (!entry)
        continue
      if (item.start > cursor)
        body.push(<SpacerRow key={`gap-${item.key}`} height={item.start - cursor} colSpan={colSpan} />)
      body.push(
        <LogRow
          key={entry.id}
          entry={entry}
          index={item.index}
          columns={columns}
          selected={entry.id === selectedId}
          onToggle={onToggle}
          measureRef={virtualizer.measureElement}
        />,
      )
      cursor = item.end
    }
    const end = virtualizer.getTotalSize() + margin
    if (end > cursor)
      body.push(<SpacerRow key="end" height={end - cursor} colSpan={colSpan} />)
  }

  return (
    <div
      ref={scrollerRef}
      data-slot="logs-table"
      className={cn('flex min-h-0 flex-1 flex-col overflow-auto outline-none [overflow-anchor:none]', className)}
      tabIndex={0}
      aria-busy={isLoading || isFetching || undefined}
      onKeyDown={onKeyDown}
    >
      {showErrorBanner && (
        <div
          role="alert"
          data-slot="logs-error-banner"
          className="border-destructive/30 bg-destructive/5 text-foreground sticky top-0 z-20 flex items-center gap-2 border-b px-4 py-1.5 text-xs"
        >
          <Icon icon={TriangleAlert} size={14} className="text-destructive shrink-0" />
          <span className="min-w-0 truncate">
            <span className="font-medium">Refresh failed.</span>
            {' '}
            <span className="text-muted-foreground">Showing the last successful result.</span>
            {' '}
            <code className="font-mono">{error}</code>
          </span>
          <span className="ml-auto shrink-0">{retry}</span>
        </div>
      )}
      {/* Only the rows near the view are rendered; spacer rows stand in for
          the rest. aria-rowcount and aria-rowindex give assistive tech the
          full size and each row's place in it. */}
      <table
        aria-rowcount={hasRows ? entries.length + 1 : undefined}
        className="w-full shrink-0 caption-bottom table-auto border-separate border-spacing-0 text-sm"
      >
        <TableHeader ref={headRef} className="sticky top-0 z-10 [&_tr]:border-0">
          <TableRow aria-rowindex={hasRows ? 1 : undefined} className="border-0 hover:bg-transparent">
            {columns.map(column => (
              <TableHead
                key={column.id}
                data-hug={columnSize(column) === 'hug' ? column.id : undefined}
                className={cn(HEAD_CELL_CLASS, columnHeadClass(column), column.headerClassName)}
                style={columnWidthStyle(column)}
              >
                {columnHeader(column)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {/* Earlier results stay while a request is in flight, dimmed so the
            change reads as pending rather than done. */}
        <TableBody
          ref={bodyRef}
          data-fetching={isFetching && hasRows ? '' : undefined}
          className="transition-opacity duration-150 data-fetching:opacity-60"
          onFocus={onBodyFocus}
          onBlur={onBodyBlur}
        >
          {showSkeleton && (
            Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <TableRow key={`skeleton-${index}`} data-slot="logs-skeleton-row" className="border-0 hover:bg-transparent">
                {columns.map(column => (
                  <LogCell key={column.id} column={column}>
                    {columnSkeleton(column, index)}
                  </LogCell>
                ))}
              </TableRow>
            ))
          )}
          {body}
        </TableBody>
      </table>
      <LogsLoadMore scrollerRef={scrollerRef} />
      {showError && (
        <LogsTableState
          role="alert"
          slot="logs-error"
          tone="destructive"
          icon={<Icon icon={TriangleAlert} />}
          title={labels.errorTitle}
          description={(
            <code className="bg-muted text-foreground inline-block max-w-full rounded-md border px-2 py-1 text-left font-mono text-3xs leading-4 break-all">
              {error}
            </code>
          )}
          action={retry}
        />
      )}
      {showEmpty && (
        <LogsTableState
          slot="logs-empty"
          icon={<Icon icon={Inbox} />}
          title={labels.emptyTitle}
          description={hasActiveFilters || search
            ? 'Try widening the range or clearing the filters.'
            : 'Try widening the range or check back in a moment.'}
          action={(hasActiveFilters || search) && (
            <Button
              type="secondary"
              theme="outline"
              size="small"
              onClick={() => {
                resetFilters()
                setSearch('')
              }}
            >
              Clear filters
            </Button>
          )}
        />
      )}
    </div>
  )
}
