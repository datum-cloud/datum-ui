'use client'

import { useSyncExternalStore } from 'react'
import { getActivityClock, subscribeActivityClock } from '../utils/clock'

/**
 * Current time for relative timestamps, refreshed every 30s for every
 * subscriber at once (one interval for the page, not one per row).
 */
export function useActivityClock(): number {
  return useSyncExternalStore(subscribeActivityClock, getActivityClock, getActivityClock)
}
