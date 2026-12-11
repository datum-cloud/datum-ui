/// <reference types="@testing-library/jest-dom/vitest" />
import type { LogColumnSpec, LogEntry, LogsRootProps } from '../types'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Logs } from '../logs'

/** The row height the table assumes when rows have no layout (jsdom). */
const ROW = 37
const VIEW = 370

function makeEntries(count: number, prefix = 'e', start = 0): LogEntry[] {
  return Array.from({ length: count }, (_, i) => {
    const n = start + i
    const ms = Date.parse('2026-08-13T12:00:00.000Z') - n * 1000
    return {
      id: `${prefix}-${n}`,
      timestamp: new Date(ms),
      timestampNs: `${ms}000000`,
      line: `GET /items/${prefix}-${n} 200 3ms`,
      labels: { severity: 'INFO', service_name: 'api' },
    }
  })
}

function scroller(): HTMLElement {
  return document.querySelector<HTMLElement>('[data-slot="logs-table"]')!
}

function renderedRows(): HTMLElement[] {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1)
}

function scrollTo(top: number) {
  act(() => {
    scroller().scrollTop = top
    fireEvent.scroll(scroller())
  })
}

function Table(props: Partial<LogsRootProps>) {
  return (
    <Logs.Root entries={[]} {...props}>
      <Logs.Table />
    </Logs.Root>
  )
}

/**
 * jsdom has no layout. Give the table's scroller a 370px view (ten rows), a
 * scroll height and a working `scrollTo`, so the virtualiser has something to
 * window over.
 */
let restoreLayout: () => void
beforeEach(() => {
  const clientHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!
  const scrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!
  const scrollToFn = Element.prototype.scrollTo
  Object.defineProperty(Element.prototype, 'clientHeight', {
    configurable: true,
    get(this: Element) {
      return this instanceof HTMLElement && this.dataset.slot === 'logs-table' ? VIEW : 0
    },
  })
  // Tall enough that no scroll in these tests is clamped.
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      return this instanceof HTMLElement && this.dataset.slot === 'logs-table' ? 1_000_000 : 0
    },
  })
  Element.prototype.scrollTo = function scrollToMock(this: Element, options?: ScrollToOptions | number) {
    const top = typeof options === 'object' ? options.top : undefined
    if (top !== undefined) {
      this.scrollTop = top
      this.dispatchEvent(new Event('scroll'))
    }
  } as typeof Element.prototype.scrollTo
  restoreLayout = () => {
    Object.defineProperty(Element.prototype, 'clientHeight', clientHeight)
    Object.defineProperty(Element.prototype, 'scrollHeight', scrollHeight)
    Element.prototype.scrollTo = scrollToFn
  }
})
afterEach(() => restoreLayout())

describe('logs table virtualisation', () => {
  it('renders only a window of rows, with the full size for assistive tech', () => {
    render(<Table entries={makeEntries(5000)} />)

    const table = screen.getByRole('table')
    expect(table).toHaveAttribute('aria-rowcount', '5001')
    const rows = renderedRows()
    expect(rows.length).toBeGreaterThan(5)
    expect(rows.length).toBeLessThan(60)
    expect(rows[0]).toHaveAttribute('aria-rowindex', '2')
    expect(within(table).getAllByRole('row')[0]).toHaveAttribute('aria-rowindex', '1')
    // Spacer rows hold the scroll height for the rest and are hidden from the tree.
    const spacer = table.querySelector('[data-slot="logs-table-spacer"]')
    expect(spacer).toHaveAttribute('aria-hidden', 'true')
    expect(spacer!.querySelector('td')!.style.height).toBe(`${(5000 - rows.length) * ROW}px`)
  })

  it('moves the window as the table scrolls', () => {
    render(<Table entries={makeEntries(5000)} />)
    scrollTo(2500 * ROW)

    const rows = renderedRows()
    const indexes = rows.map(row => Number(row.getAttribute('aria-rowindex')))
    expect(indexes).toContain(2502)
    expect(rows.length).toBeLessThan(60)
    expect(screen.queryByText('/items/e-0')).not.toBeInTheDocument()
  })

  it('scrolls the selected row into view as the keyboard moves the selection', () => {
    render(<Table entries={makeEntries(500)} />)
    const el = scroller()
    el.focus()

    for (let i = 0; i < 15; i++)
      fireEvent.keyDown(el, { key: 'ArrowDown' })

    // Row 15 (index 14) ends at 15 rows; the view is ten rows tall.
    expect(el.scrollTop).toBe(15 * ROW - VIEW)
    const selected = screen.getByRole('row', { selected: true })
    expect(selected).toHaveAttribute('aria-rowindex', '16')
    expect(document.activeElement).toBe(el)

    for (let i = 0; i < 12; i++)
      fireEvent.keyDown(el, { key: 'ArrowUp' })
    expect(el.scrollTop).toBe(2 * ROW)
    expect(screen.getByRole('row', { selected: true })).toHaveAttribute('aria-rowindex', '4')
  })

  it('scrolls to a row selected from outside, but not when rows move under it', () => {
    const entries = makeEntries(500)
    const { rerender } = render(<Table entries={entries} selectedId="e-300" />)
    expect(scroller().scrollTop).toBe(301 * ROW - VIEW)

    // The user scrolls away; new rows arrive above. The view stays put.
    scrollTo(100 * ROW)
    rerender(<Table entries={[...makeEntries(3, 'live'), ...entries]} selectedId="e-300" />)
    expect(scroller().scrollTop).toBe(103 * ROW)
  })

  it('keeps a scrolled view in place when live rows are prepended', () => {
    const entries = makeEntries(1000)
    const { rerender } = render(<Table entries={entries} />)
    scrollTo(400 * ROW)
    const firstText = (index: number) => screen.getByText(`/items/e-${index}`)
    expect(firstText(400)).toBeInTheDocument()

    rerender(<Table entries={[...makeEntries(5, 'live'), ...entries]} />)
    expect(scroller().scrollTop).toBe(405 * ROW)
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '1006')
    expect(firstText(400).closest('tr')).toHaveAttribute('aria-rowindex', '407')
  })

  it('shows prepended rows when the view is at the top', () => {
    const entries = makeEntries(1000)
    const { rerender } = render(<Table entries={entries} />)
    rerender(<Table entries={[...makeEntries(5, 'live'), ...entries]} />)

    expect(scroller().scrollTop).toBe(0)
    expect(renderedRows()[0]).toHaveTextContent('/items/live-0')
  })

  it('keeps a row with focus rendered while it is scrolled out of view', () => {
    const columns: LogColumnSpec[] = [
      'time',
      { id: 'open', header: 'Open', cell: ({ entry }) => <button type="button">{`open ${entry.id}`}</button> },
    ]
    render(<Table entries={makeEntries(2000)} columns={columns} />)
    const button = screen.getByRole('button', { name: 'open e-3' })
    act(() => button.focus())

    scrollTo(1500 * ROW)
    expect(button).toBeInTheDocument()
    expect(document.activeElement).toBe(button)
    // Gaps either side of it keep the rows in place.
    expect(screen.getByRole('table').querySelectorAll('[data-slot="logs-table-spacer"]').length).toBeGreaterThanOrEqual(2)

    scrollTo(0)
    expect(document.activeElement).toBe(button)
  })

  it('selects and unselects a row on click', () => {
    const onSelectedIdChange = vi.fn()
    const entries = makeEntries(50)
    const { rerender } = render(<Table entries={entries} onSelectedIdChange={onSelectedIdChange} />)
    fireEvent.click(screen.getByText('/items/e-2'))
    expect(onSelectedIdChange).toHaveBeenLastCalledWith('e-2')

    rerender(<Table entries={entries} selectedId="e-2" onSelectedIdChange={onSelectedIdChange} />)
    fireEvent.click(screen.getByText('/items/e-2'))
    expect(onSelectedIdChange).toHaveBeenLastCalledWith(null)
  })
})

describe('logs table load more', () => {
  type Callback = (records: { isIntersecting: boolean }[]) => void
  let observers: { callback: Callback, disconnected: boolean }[]
  const original = globalThis.IntersectionObserver

  beforeEach(() => {
    observers = []
    globalThis.IntersectionObserver = class {
      record: { callback: Callback, disconnected: boolean }
      constructor(callback: Callback) {
        this.record = { callback, disconnected: false }
        observers.push(this.record)
      }

      observe() {}
      disconnect() {
        this.record.disconnected = true
      }
    } as unknown as typeof IntersectionObserver
  })
  afterEach(() => {
    globalThis.IntersectionObserver = original
  })

  /** Report the footer's visibility to the live observer, as the browser does. */
  function footerInView(visible: boolean) {
    const live = observers.filter(o => !o.disconnected)
    expect(live).toHaveLength(1)
    act(() => live[0]!.callback([{ isIntersecting: visible }]))
  }

  it('loads once each time the end comes into view', () => {
    const onLoadMore = vi.fn()
    const first = makeEntries(100)
    const props = { onLoadMore, hasMore: true }
    const { rerender } = render(<Table entries={first} {...props} />)

    footerInView(true)
    expect(onLoadMore).toHaveBeenCalledTimes(1)
    // More reports before the host responds don't ask again.
    footerInView(true)
    expect(onLoadMore).toHaveBeenCalledTimes(1)

    rerender(<Table entries={first} {...props} isFetchingMore />)
    expect(observers.every(o => o.disconnected)).toBe(true)

    // The page lands. The footer was in view before; that reading is stale,
    // so nothing loads until the new observer reports.
    const second = [...first, ...makeEntries(100, 'e', 100)]
    rerender(<Table entries={second} {...props} />)
    expect(onLoadMore).toHaveBeenCalledTimes(1)
    footerInView(false)
    expect(onLoadMore).toHaveBeenCalledTimes(1)

    // The reader reaches the end again.
    footerInView(true)
    expect(onLoadMore).toHaveBeenCalledTimes(2)
  })

  it('keeps loading while a short page leaves the end in view', () => {
    const onLoadMore = vi.fn()
    const first = makeEntries(3)
    const { rerender } = render(<Table entries={first} onLoadMore={onLoadMore} hasMore />)
    footerInView(true)
    rerender(<Table entries={first} onLoadMore={onLoadMore} hasMore isFetchingMore />)
    rerender(<Table entries={[...first, ...makeEntries(3, 'e', 3)]} onLoadMore={onLoadMore} hasMore />)
    footerInView(true)
    expect(onLoadMore).toHaveBeenCalledTimes(2)
  })

  it('stops loading on scroll after a failure, and at the end', () => {
    const onLoadMore = vi.fn()
    const entries = makeEntries(10)
    const { rerender } = render(<Table entries={entries} onLoadMore={onLoadMore} hasMore loadMoreError="boom" />)
    expect(observers.filter(o => !o.disconnected)).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()

    rerender(<Table entries={entries} onLoadMore={onLoadMore} hasMore={false} />)
    expect(observers.filter(o => !o.disconnected)).toHaveLength(0)
    expect(screen.getByText('End of results')).toBeInTheDocument()
    expect(onLoadMore).not.toHaveBeenCalled()
  })
})
