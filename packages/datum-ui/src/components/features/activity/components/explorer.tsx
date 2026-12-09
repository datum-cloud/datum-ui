'use client'

import type { ActivityFeedProps } from './feed'
import type { ActivityFilterControl } from './types'
import { cn } from '../../../../utils/cn'
import { ActivityDetail } from './detail'
import { ActivityFeed } from './feed'
import { ActivityToolbar } from './toolbar'

export interface ActivityExplorerProps {
  /** Attributes the toolbar's Filter menu offers. */
  controls?: readonly ActivityFilterControl[]
  /** Show the raw Activity JSON in the detail. Staff and provider surfaces only. Default false. */
  rawObject?: boolean
  /** Passed to the feed (density, verb, timestamp, onItemClick, …). */
  feed?: Omit<ActivityFeedProps, 'children'>
  className?: string
}

/**
 * The full page: toolbar, feed and the detail sheet. Give it a height (or
 * let it grow with the page); the feed scrolls inside it when bounded.
 */
export function ActivityExplorer({ controls, rawObject = false, feed, className }: ActivityExplorerProps) {
  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-1', className)} data-slot="activity-explorer">
      <ActivityToolbar controls={controls} />
      <div className="min-h-0 flex-1 overflow-y-auto" data-slot="activity-explorer-scroll">
        <ActivityFeed {...feed} />
      </div>
      <ActivityDetail rawObject={rawObject} />
    </div>
  )
}
