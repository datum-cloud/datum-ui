/**
 * One shared clock for relative timestamps: a single 30s interval for every
 * subscriber (not one per row), started on the first subscriber and stopped
 * when the last one leaves. Read it with `useActivityClock`.
 */

export const ACTIVITY_CLOCK_TICK_MS = 30_000

let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function tick() {
  now = Date.now()
  for (const listener of listeners)
    listener()
}

export function subscribeActivityClock(listener: () => void): () => void {
  listeners.add(listener)
  if (!timer) {
    now = Date.now()
    timer = setInterval(tick, ACTIVITY_CLOCK_TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

export function getActivityClock(): number {
  return now
}

/** Number of active subscribers (tests). */
export function activityClockSubscribers(): number {
  return listeners.size
}
