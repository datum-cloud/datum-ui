'use client'

import type { RefObject } from 'react'
import type { ActivityLiveStatus as LiveState } from '../types'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { cn } from '../../../../utils/cn'
import { Tooltip } from '../../../base/tooltip'
import { focusableNeighbour } from '../utils/focus'
import { useActivity } from './context'
import { pulse, ringLoop } from './motion'

const STATES: Record<LiveState, { label: string, dot: string, hint: string }> = {
  off: { label: 'Live', dot: 'bg-muted-foreground', hint: 'New activity appears as it happens' },
  connecting: { label: 'Connecting', dot: 'bg-muted-foreground', hint: 'Opening the live stream' },
  live: { label: 'Live', dot: 'bg-success', hint: 'New activity appears as it happens' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-warning', hint: 'The live stream dropped; retrying' },
  error: { label: 'Not live', dot: 'bg-destructive', hint: 'Live updates stopped; pause and resume to try again' },
  unavailable: {
    label: 'Live unavailable',
    dot: 'bg-muted-foreground',
    hint: 'You don\'t have permission to stream activity here; the list still loads',
  },
}

/**
 * Status dot. While live, a slow, quiet ring and one brief pulse per batch
 * of arrivals; nothing moves under prefers-reduced-motion.
 */
function LiveDot({ status, arrivals }: { status: LiveState, arrivals: number }) {
  const dotRef = useRef<HTMLSpanElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)
  const live = status === 'live'

  useEffect(() => (live ? ringLoop(ringRef.current) : undefined), [live])
  useEffect(() => {
    if (arrivals > 0)
      pulse(dotRef.current)
  }, [arrivals])

  return (
    <span aria-hidden className="relative flex size-1.5 shrink-0" data-slot="activity-live-dot">
      {live && <span ref={ringRef} className={cn('absolute inset-0 rounded-full opacity-0', STATES.live.dot)} />}
      <span
        ref={dotRef}
        className={cn(
          'relative size-1.5 rounded-full',
          STATES[status].dot,
          // Working on it: a slow pulse until the stream is up (still under reduced motion).
          (status === 'connecting' || status === 'reconnecting') && 'animate-pulse motion-reduce:animate-none',
        )}
      />
    </span>
  )
}

/**
 * The live stream's state as quiet text beside a heading (a dot plus a word,
 * the detail in a tooltip), so it never reads as a control. Renders nothing
 * while live is off, or when the stream isn't available.
 */
export function ActivityLiveStatus({ className }: { className?: string }) {
  const { feed } = useActivity()
  const status = feed.liveStatus
  if (status === 'off' || status === 'unavailable')
    return null
  const { label, hint } = STATES[status]
  return (
    <Tooltip message={hint}>
      <span
        className={cn('text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap', className)}
        data-slot="activity-live-status"
        data-status={status}
      >
        <LiveDot status={status} arrivals={feed.arrivals} />
        {label}
      </span>
    </Tooltip>
  )
}

/**
 * When the element unmounts while it holds focus, move focus to its nearest
 * neighbour in the toolbar (or its surroundings) rather than to the page.
 * Runs as a layout cleanup, while the element is still in the document.
 */
function useFocusNeighbourOnUnmount(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (!el?.isConnected || !el.contains(document.activeElement))
        return
      const scope = el.closest('[data-slot="activity-toolbar"]') ?? el.parentElement?.parentElement ?? el.ownerDocument.body
      focusableNeighbour(el, scope)?.focus()
    }
  }, [ref])
}

function LiveToggleButton({ on, status, label, hint, onToggle, arrivals, className }: {
  on: boolean
  status: LiveState
  label: string
  hint: string
  onToggle: () => void
  arrivals: number
  className?: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  // The switch goes away when the server refuses the stream; don't strand focus.
  useFocusNeighbourOnUnmount(ref)
  return (
    <Tooltip message={hint}>
      <button
        ref={ref}
        type="button"
        aria-pressed={on}
        onClick={onToggle}
        className={cn(
          'text-muted-foreground inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs whitespace-nowrap',
          'transition-colors duration-150 ease-out focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
          'hover:text-foreground cursor-pointer',
          on && 'text-foreground',
          className,
        )}
        data-slot="activity-live-toggle"
        data-status={status}
      >
        <LiveDot status={status} arrivals={arrivals} />
        {label}
      </button>
    </Tooltip>
  )
}

/**
 * A small live indicator that is also the switch: a dot and "Live" while
 * streaming (click to pause), "Paused" otherwise (click to resume). Not a
 * bordered button. Renders nothing where live can't work (a closed time
 * range, user scope, a client without `watch`) or where the stream was
 * refused: a switch that can only say "unavailable" is noise.
 */
export function ActivityLiveToggle({ className }: { className?: string }) {
  const { live, setLive, liveAvailable, feed } = useActivity()
  const on = live && liveAvailable
  const status: LiveState = on ? feed.liveStatus : 'off'
  if (!liveAvailable || status === 'unavailable')
    return null
  // Until the first page lands the stream is "off"; it still reads as Live.
  const label = on ? STATES[status].label : 'Paused'
  const hint = on ? `${STATES[status].hint}. Click to pause.` : 'Live updates are paused. Click to resume.'

  return (
    <LiveToggleButton
      on={on}
      status={status}
      label={label}
      hint={hint}
      onToggle={() => setLive(!live)}
      arrivals={feed.arrivals}
      className={className}
    />
  )
}
