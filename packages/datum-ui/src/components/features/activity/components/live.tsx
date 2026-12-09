'use client'

import type { ActivityLiveStatus as LiveState } from '../types'
import { useEffect, useRef } from 'react'
import { cn } from '../../../../utils/cn'
import { Tooltip } from '../../../base/tooltip'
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
 * while live is off.
 */
export function ActivityLiveStatus({ className }: { className?: string }) {
  const { feed } = useActivity()
  const status = feed.liveStatus
  if (status === 'off')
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
 * A small live indicator that is also the switch: a dot and "Live" while
 * streaming (click to pause), "Paused" otherwise (click to resume). Not a
 * bordered button. Disabled, with the reason in a tooltip, where live can't
 * work: a closed time range, user scope, or a client without `watch`.
 */
export function ActivityLiveToggle({ className }: { className?: string }) {
  const { live, setLive, liveAvailable, feed, scope } = useActivity()
  const on = live && liveAvailable
  const status: LiveState = on ? feed.liveStatus : 'off'
  // Until the first page lands the stream is "off"; it still reads as Live.
  const label = on ? STATES[status].label : 'Paused'
  const hint = !liveAvailable
    ? (scope.type === 'user'
        ? 'Live updates aren\'t available for a person\'s activity.'
        : 'Live updates need a time range that runs until now.')
    : on ? `${STATES[status].hint}. Click to pause.` : 'Live updates are paused. Click to resume.'

  const button = (
    <button
      type="button"
      aria-pressed={on}
      disabled={!liveAvailable}
      onClick={() => setLive(!live)}
      className={cn(
        'text-muted-foreground inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap',
        'transition-colors duration-150 ease-out focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        liveAvailable ? 'hover:text-foreground cursor-pointer' : 'cursor-not-allowed',
        on && 'text-foreground',
        className,
      )}
      data-slot="activity-live-toggle"
      data-status={status}
    >
      <LiveDot status={status} arrivals={feed.arrivals} />
      {label}
    </button>
  )

  return (
    <Tooltip message={hint}>
      {liveAvailable ? button : <span className="inline-flex" tabIndex={0}>{button}</span>}
    </Tooltip>
  )
}
