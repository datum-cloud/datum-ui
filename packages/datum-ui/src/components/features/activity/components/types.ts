import type { ElementType, MouseEvent, ReactNode } from 'react'
import type { ActivityFeed } from '../hooks/use-activity-feed'
import type {
  Activity,
  ActivityClient,
  ActivityFilters,
  ActivityLink,
  ActivityResourceFilter,
  ActivityScope,
  ActivityTimeRange,
  ResourceRef,
} from '../types'
import type { ActivityCollapseMode } from '../utils/collapse'
import type { ActivityCurrentUser } from '../utils/current-user'

/** What a link points at: a resource, from a summary link or a detail field. */
export interface ActivityLinkTarget {
  resource: ResourceRef
  /** The summary link, when the target is a span of the summary text. */
  link?: ActivityLink
  /** The activity the link appears in. */
  activity: Activity
}

/**
 * Where a link goes. `href` renders an anchor (through `linkComponent` when
 * set); add `onClick` to route client-side. `onClick` alone renders a button.
 */
export type ActivityResolvedLink
  = | {
    href: string
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
    target?: string
    rel?: string
  }
  | { onClick: (event: MouseEvent<HTMLButtonElement>) => void }

/** Resolve a resource mention to a link; return null to render plain text. */
export type ActivityLinkResolver = (target: ActivityLinkTarget) => ActivityResolvedLink | null | undefined

/** A value, or a function of the current value (like `setState`). */
export type ActivityFiltersChange = ActivityFilters | ((current: ActivityFilters) => ActivityFilters)

/**
 * What a reader can filter by. `verb`, `kind`, `actor` and `interface` are
 * fields of the Filter button; `changeSource` is the "Show system activity"
 * switch in the toolbar's display options.
 */
export type ActivityFilterControl = 'changeSource' | 'verb' | 'kind' | 'actor' | 'interface'

/** Row density: `comfortable` for pages, `compact` for panels and narrow columns. */
export type ActivityDensity = 'comfortable' | 'compact'

/**
 * Row timestamp style, or false to hide it: `relative` ("3m", then a short
 * date), `clock` (the time of day, "14:32") or `absolute` ("9 Dec, 14:32").
 */
export type ActivityTimestampMode = 'relative' | 'absolute' | 'clock' | false

/** Where a row's detail opens: in place beneath the row, or in the `Activity.Detail` sheet. */
export type ActivityDetailMode = 'inline' | 'sheet'

/** Where the open detail stands: nothing open, shown, being looked up, or gone. */
export type ActivitySelectedStatus = 'idle' | 'ready' | 'loading' | 'not-found'

export interface ActivityRootProps {
  /**
   * Transport. Create it once (module scope or `useMemo`). Required unless
   * `feed` is passed; also used for filter options and for opening a shared
   * link to an activity outside the loaded pages.
   */
  client?: ActivityClient
  /** Whose activity: a project, an organization, a user, or the platform. */
  scope: ActivityScope
  /** Limit the feed to one resource (or a family by name prefix). */
  resource?: ActivityResourceFilter
  /** Extra raw CEL, ANDed with everything else. */
  extra?: string
  /** Always applied; their filter controls are hidden. */
  lockedFilters?: ActivityFilters

  /** User filters, including the search text (`filters.search`). Controlled. */
  filters?: ActivityFilters
  /**
   * Default `DEFAULT_ACTIVITY_FILTERS`: system activity hidden
   * (`{ changeSource: 'human' }`). Pass `{}` to show everything.
   */
  defaultFilters?: ActivityFilters
  onFiltersChange?: (filters: ActivityFilters) => void

  /** Controlled time range. Default the last 7 days. */
  timeRange?: ActivityTimeRange
  defaultTimeRange?: ActivityTimeRange
  onTimeRangeChange?: (range: ActivityTimeRange) => void

  /** Group rows by resource within each day. */
  groupByResource?: boolean
  defaultGroupByResource?: boolean
  onGroupByResourceChange?: (value: boolean) => void

  /** Name of the activity whose detail is open. */
  selectedName?: string | null
  defaultSelectedName?: string | null
  onSelectedNameChange?: (name: string | null) => void

  /**
   * Stream new activity in. Needs `client.watch` and an open-ended range, and
   * is always off for user scope. Default false.
   */
  live?: boolean
  defaultLive?: boolean
  onLiveChange?: (live: boolean) => void

  /** Items per request. Default 30; lower it for a short panel. */
  pageSize?: number
  /**
   * Fold runs of repeated events into one row with "+N similar": same actor,
   * same resource, within 15 minutes. Default: `system` (system changes
   * only) for comfortable feeds, `all` for compact ones. Never applied while
   * grouped by resource.
   */
  collapse?: ActivityCollapseMode
  /** Turn resource mentions into links. Unresolved mentions render as text. */
  resolveLink?: ActivityLinkResolver
  /**
   * Renders resolved `href` links, e.g. React Router's `Link`. It receives both
   * `href` and `to`. Default `<a>`.
   */
  linkComponent?: ElementType
  /**
   * Who is looking at the feed. Their own changes read "You" in rows and
   * thread headers, and their name is followed by "(you)" in the detail.
   * Matched on `uid` (an activity's `spec.actor.uid`), or on `email` /
   * `username` against the actor's username and email, ignoring case (never
   * on a display name). Filters keep real names.
   */
  currentUser?: ActivityCurrentUser
  /**
   * Show the platform's own automation as it is named internally: the
   * controller (`network-services-operator`), its full name in tooltips and
   * the detail, each controller as an actor filter option. For staff tools.
   * Default false: automation is "Datum", an "Automatic change", with one
   * name for all of it; the "Show system activity" switch (`changeSource`)
   * shows or hides it as a whole.
   */
  showSystemDetails?: boolean

  /**
   * A feed you computed with `useActivityFeed`, used instead of Root's own.
   * Pass it the same `filters`, `timeRange` and `live` that Root holds
   * (control them on both), or the controls won't affect it.
   */
  feed?: ActivityFeed

  className?: string
  children?: ReactNode
}

export interface ActivityContextValue {
  client: ActivityClient | undefined
  scope: ActivityScope
  resource: ActivityResourceFilter | undefined
  extra: string | undefined
  lockedFilters: ActivityFilters | undefined
  feed: ActivityFeed

  /** User filters (without locked ones). */
  filters: ActivityFilters
  /** User filters merged with locked ones: what the query uses. */
  effectiveFilters: ActivityFilters
  setFilters: (update: ActivityFiltersChange) => void
  /** Drop every filter, the default "hide system activity" included. */
  clearFilters: () => void
  hasActiveFilters: boolean
  search: string
  setSearch: (search: string) => void

  timeRange: ActivityTimeRange
  setTimeRange: (range: ActivityTimeRange) => void
  groupByResource: boolean
  setGroupByResource: (value: boolean) => void
  live: boolean
  setLive: (live: boolean) => void
  /** Live mode can work here (open-ended range, not user scope, a watch). */
  liveAvailable: boolean

  selectedName: string | null
  /** Open an activity's detail, or close it with null. */
  selectActivity: (activity: Activity | null) => void
  selectedActivity: Activity | null
  selectedStatus: ActivitySelectedStatus

  /** Root's `collapse`, when set; feeds pick a default per density otherwise. */
  collapse: ActivityCollapseMode | undefined
  resolveLink: ActivityLinkResolver | undefined
  linkComponent: ElementType | undefined
  /** Root's `currentUser`, when it names anyone. */
  currentUser: ActivityCurrentUser | undefined
  /** Display names for actor names seen so far, for filter options and chips. */
  actorNames: Readonly<Record<string, string>>
  /** Actor names seen so far that loaded activities mark as automation; they read "Datum" unless `showSystemDetails`. */
  systemActorNames: ReadonlySet<string>
  /** Which optional parts are mounted, so rows only offer what can be shown. */
  mounted: { detail: boolean, filters: boolean }
}
