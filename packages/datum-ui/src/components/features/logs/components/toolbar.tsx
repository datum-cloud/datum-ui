'use client'

import type { ReactNode } from 'react'
import type { LogsLiveStatus } from '../types'
import { Download, RefreshCw, Search } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Input } from '../../../base/input'
import { Icon } from '../../../icons/icon-wrapper'
import { focusableNeighbour } from '../../activity/utils/focus'
import { useLogs } from '../hooks/use-logs'

export function LogsSearch({
  placeholder: placeholderProp,
  className,
}: {
  /** Default: Root's `labels.search` ("Search logs..."). */
  placeholder?: string
  className?: string
}) {
  const { search, setSearch, labels } = useLogs()
  const placeholder = placeholderProp ?? labels.search
  const [value, setValue] = useState(search)
  const searchRef = useRef(search)
  const skipNextSync = useRef(false)
  searchRef.current = search

  useEffect(() => {
    if (skipNextSync.current) {
      skipNextSync.current = false
      return
    }
    setValue(search)
  }, [search])

  useEffect(() => {
    if (value === searchRef.current)
      return
    const timer = setTimeout(() => {
      skipNextSync.current = true
      setSearch(value)
    }, 250)
    return () => clearTimeout(timer)
  }, [value, setSearch])

  return (
    <div className={cn('relative min-w-0 flex-1 self-stretch', className)}>
      <Icon icon={Search} className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
      {/* Borderless and as tall as the toolbar, like the search in Datum's
          list tables; a tint marks focus in place of the ring. */}
      <Input
        value={value}
        onChange={event => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full rounded-none border-0 bg-transparent pl-9 shadow-none focus-visible:bg-muted/40 focus-visible:shadow-none focus-visible:ring-0 dark:bg-transparent"
        data-slot="logs-search"
      />
    </div>
  )
}

const LIVE_STATUS_LABEL: Record<LogsLiveStatus, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
  error: 'Not live',
}

/**
 * Pressed-state Live switch. Hidden when Root's `liveAvailable` is false. A
 * source that reports `liveStatus` shows "Connecting", "Reconnecting" or
 * "Not live" in its place while live is on.
 */
export function LogsLiveToggle({ className }: { className?: string }) {
  const { liveAvailable } = useLogs()
  if (!liveAvailable)
    return null
  return <LiveToggleButton className={className} />
}

function LiveToggleButton({ className }: { className?: string }) {
  const { live, setLive, liveStatus } = useLogs()
  const ref = useRef<HTMLSpanElement>(null)
  // The toggle goes away when a source turns live off for good (the server
  // refused the stream); keep keyboard focus in the toolbar instead of <body>.
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (!el?.isConnected || !el.contains(document.activeElement))
        return
      const scope = el.closest('[data-slot="logs-toolbar"]') ?? el.parentElement ?? el.ownerDocument.body
      focusableNeighbour(el, scope)?.focus()
    }
  }, [])
  const status = live ? liveStatus : undefined
  const settling = status === 'connecting' || status === 'reconnecting'

  return (
    <span ref={ref} className="contents">
      <Button
        type="secondary"
        theme="outline"
        size="xs"
        aria-pressed={live}
        onClick={() => setLive(!live)}
        className={cn('gap-2', className)}
        data-slot="logs-live"
        data-status={status}
      >
        <span
          aria-hidden
          className={cn(
            'size-2 rounded-full',
            live ? 'bg-destructive animate-pulse motion-reduce:animate-none' : 'bg-muted-foreground/40',
            settling && 'bg-warning',
            status === 'error' && 'bg-muted-foreground animate-none',
          )}
        />
        {status ? LIVE_STATUS_LABEL[status] : 'Live'}
      </Button>
    </span>
  )
}

export function LogsToolbar({
  children,
  leading,
  className,
}: {
  /** Controls after the search, before Live, Refresh and Export. */
  children?: ReactNode
  /** Controls before the search, set off by a divider (the explorer's Show filters button). */
  leading?: ReactNode
  className?: string
}) {
  const { onRefresh, onExport, entries, isFetching, live } = useLogs()
  const refreshing = isFetching && !live

  return (
    <div
      data-slot="logs-toolbar"
      // h-10 with its border, like the action bar above Datum's list tables.
      className={cn('relative flex h-10 shrink-0 items-center gap-1 border-b pr-2', className)}
    >
      {leading && (
        <div data-slot="logs-toolbar-leading" className="flex shrink-0 items-center self-stretch border-r px-1.5">
          {leading}
        </div>
      )}
      <LogsSearch />
      {children}
      <LogsLiveToggle />
      {onRefresh && (
        <Button
          type="secondary"
          theme="outline"
          size="icon"
          aria-label="Refresh logs"
          className="size-7"
          onClick={onRefresh}
        >
          <Icon icon={RefreshCw} className={cn(refreshing && 'animate-spin')} />
        </Button>
      )}
      {onExport && (
        <Button
          type="secondary"
          theme="outline"
          size="icon"
          aria-label="Export logs"
          className="size-7"
          onClick={() => onExport(entries)}
        >
          <Icon icon={Download} />
        </Button>
      )}
      {refreshing && (
        <div
          role="progressbar"
          aria-label="Loading logs"
          data-slot="logs-progress"
          className="bg-primary/60 absolute inset-x-0 -bottom-px h-0.5 animate-pulse"
        />
      )}
    </div>
  )
}
