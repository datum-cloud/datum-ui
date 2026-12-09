import type { Activity as ActivityRecord } from './types'
import { ActivityActor } from './components/actor'
import { ActivityChanges } from './components/changes'
import { ActivityDetail, ActivityDetailContent, ActivityInlineDetail } from './components/detail'
import { ActivityExplorer } from './components/explorer'
import { ActivityFeed } from './components/feed'
import { ActivityActiveFilters, ActivityFilterControls, ActivityTimeRange } from './components/filters'
import { ActivityItem } from './components/item'
import { ActivityLiveStatus, ActivityLiveToggle } from './components/live'
import { ActivityRawObject } from './components/raw-object'
import { ActivityRoot } from './components/root'
import { ActivitySkeleton } from './components/states'
import { ActivitySummary } from './components/summary'
import { ActivityDisplayOptions, ActivityGroupToggle, ActivitySearch, ActivityToolbar } from './components/toolbar'
import { ActivityViewAll } from './components/view-all'

/**
 * One Activity record (`activity.miloapis.com/v1alpha1`). Shares its name
 * with the component object below: `Activity` in a type position is the
 * record, `Activity.Feed` and friends are the components.
 */
export type Activity = ActivityRecord

/**
 * Activity feed primitives. Wrap them in `Activity.Root`, which runs the feed
 * (`useActivityFeed`) and holds the view state:
 *
 * - Full page: `<Activity.Root …><Activity.Explorer /></Activity.Root>`
 * - Panel: `<Activity.Feed density="compact" limit={5} viewAll={{ href }} />`
 * - One line: `<Activity.Summary />`
 */
// eslint-disable-next-line ts/no-redeclare -- the record type and the components share one name on purpose
export const Activity = {
  Root: ActivityRoot,
  Explorer: ActivityExplorer,
  Toolbar: ActivityToolbar,
  Search: ActivitySearch,
  Filters: ActivityFilterControls,
  ActiveFilters: ActivityActiveFilters,
  TimeRange: ActivityTimeRange,
  GroupToggle: ActivityGroupToggle,
  DisplayOptions: ActivityDisplayOptions,
  LiveToggle: ActivityLiveToggle,
  LiveStatus: ActivityLiveStatus,
  Feed: ActivityFeed,
  Item: ActivityItem,
  Actor: ActivityActor,
  ViewAll: ActivityViewAll,
  Summary: ActivitySummary,
  Detail: ActivityDetail,
  DetailContent: ActivityDetailContent,
  InlineDetail: ActivityInlineDetail,
  Changes: ActivityChanges,
  RawObject: ActivityRawObject,
  Skeleton: ActivitySkeleton,
} as const
