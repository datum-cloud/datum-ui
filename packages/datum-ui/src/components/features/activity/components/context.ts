'use client'

import type { ElementType } from 'react'
import type { ActivityFacetField } from '../types'
import type { ActivityCurrentUser } from '../utils/current-user'
import type { ActivityContextValue, ActivityLinkResolver } from './types'
import { createContext, use, useEffect } from 'react'

export const ActivityContext = createContext<ActivityContextValue | null>(null)

/** Root state and the feed. Throws outside `<Activity.Root>`. */
export function useActivity(): ActivityContextValue {
  const context = use(ActivityContext)
  if (!context)
    throw new Error('Activity components must be used within <Activity.Root>')
  return context
}

export type ActivityPart = 'detail' | 'filters'

/**
 * Stable values rows need. Kept apart from `ActivityContext`, which changes on
 * every live tick, so memoised rows don't re-render for nothing.
 */
export interface ActivityStableContextValue {
  resolveLink: ActivityLinkResolver | undefined
  linkComponent: ElementType | undefined
  currentUser: ActivityCurrentUser | undefined
  /** Root's `showSystemDetails`. */
  showSystemDetails: boolean
  /** "Only this" / "Exclude" for a value. */
  applyFilterAction: (action: 'only' | 'exclude', field: ActivityFacetField, value: string) => void
  /** Register a mounted part; returns the unregister function. */
  registerPart: (part: ActivityPart) => () => void
  /** Register the feed's "is the top of the list in view" check. */
  registerTopVisible: (check: () => boolean) => () => void
}

export const ActivityStableContext = createContext<ActivityStableContextValue | null>(null)

export function useActivityStable(): ActivityStableContextValue {
  const context = use(ActivityStableContext)
  if (!context)
    throw new Error('Activity components must be used within <Activity.Root>')
  return context
}

/** Announce that a part (Detail, Filters) is mounted for as long as the caller is (and `enabled`). */
export function useRegisterPart(part: ActivityPart, enabled = true): void {
  const { registerPart } = useActivityStable()
  useEffect(() => (enabled ? registerPart(part) : undefined), [registerPart, part, enabled])
}
