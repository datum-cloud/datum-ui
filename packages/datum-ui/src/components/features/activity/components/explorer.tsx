'use client'

import type { ActivityFeedProps } from './feed'
import type { ActivityDetailMode, ActivityFilterControl } from './types'
import { cn } from '../../../../utils/cn'
import { ActivityDetail } from './detail'
import { ActivityFeed } from './feed'
import { ActivityToolbar } from './toolbar'

export interface ActivityExplorerProps {
  /** Attributes the toolbar's Filter button offers (see `Activity.Toolbar`). */
  controls?: readonly ActivityFilterControl[]
  /**
   * Where a row's detail opens: `inline` (default), in place beneath the
   * row, or `sheet`, in a right-hand sheet (`Activity.Detail`).
   */
  detail?: ActivityDetailMode
  /** Show the raw Activity JSON in the detail. Staff and provider surfaces only. Default false. */
  rawObject?: boolean
  /** Passed to the feed (density, verb, timestamp, onItemClick, …). */
  feed?: Omit<ActivityFeedProps, 'children' | 'detail' | 'rawObject'>
  /**
   * The explorer is one centred column, `max-w-5xl` wide, so a row's time
   * stays near its sentence on a wide screen. Override the width here
   * (`max-w-none`, `max-w-3xl`, …).
   */
  className?: string
}

/**
 * The full page: toolbar, feed and details. Give it a height (or let it
 * grow with the page); the feed scrolls inside it when bounded.
 */
export function ActivityExplorer({ controls, detail = 'inline', rawObject = false, feed, className }: ActivityExplorerProps) {
  return (
    <div className={cn('mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col gap-1', className)} data-slot="activity-explorer">
      <ActivityToolbar controls={controls} />
      <div className="min-h-0 flex-1 overflow-y-auto" data-slot="activity-explorer-scroll">
        <ActivityFeed {...feed} detail={detail} rawObject={rawObject} />
      </div>
      {detail === 'sheet' && <ActivityDetail rawObject={rawObject} />}
    </div>
  )
}
