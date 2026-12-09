'use client'

import { useEffect, useState } from 'react'

/**
 * How long a first load may take before placeholders appear. A response
 * faster than this shows nothing in between, so the list doesn't flash.
 */
export const ACTIVITY_SKELETON_DELAY_MS = 180

/** True once `ms` have passed since mount. */
export function useElapsed(ms: number): boolean {
  const [elapsed, setElapsed] = useState(ms <= 0)
  useEffect(() => {
    if (ms <= 0)
      return
    const timer = setTimeout(setElapsed, ms, true)
    return () => clearTimeout(timer)
  }, [ms])
  return elapsed
}
