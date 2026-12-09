/**
 * Activity API types (`activity.miloapis.com/v1alpha1`), the subset the feed
 * reads. Mirrors pkg/apis/activity/v1alpha1/types_activity.go,
 * types_activityquery.go and types_activityfacetquery.go in milo-os/activity.
 */

/** Interfaces a change can come through (client-reported). */
export const INTERFACE_TYPES = [
  'console',
  'cli',
  'mcp',
  'api',
  'controller',
  'terraform',
  'unknown',
] as const
export type InterfaceType = (typeof INTERFACE_TYPES)[number]

export interface ActivityInterface {
  type: InterfaceType | (string & {})
  client?: string
}

/** Who initiated a change: a person, or a controller/automation. */
export type ChangeSource = 'human' | 'system'

/**
 * Actor kinds: people (`user`), Milo service accounts (`serviceaccount`,
 * changeSource `system`), automation (`system` / `controller`) and Datum
 * staff acting on a customer's resources (`staff`: name "Datum Support", no
 * email / display name / avatar). Older records may carry other strings
 * (e.g. "machine account").
 */
export type ActorType = 'user' | 'serviceaccount' | 'system' | 'controller' | 'staff'

export interface ActivityActor {
  type: ActorType | (string & {})
  name: string
  uid?: string
  email?: string
  /**
   * Human-readable name ("Alice Nguyen"), populated server-side from the iam
   * User's given and family name. Missing for older activities, unknown users
   * and system actors.
   */
  displayName?: string
  /**
   * Avatar image URL, populated server-side from the iam User's
   * `status.avatarUrl` (usually a login-provider image). May be missing or
   * broken; show initials as the fallback.
   */
  avatarUrl?: string
}

/** Identifies a Kubernetes resource an activity is about or refers to. */
export interface ResourceRef {
  apiGroup?: string
  apiVersion?: string
  kind: string
  name: string
  namespace?: string
  uid?: string
}

/** A substring of the summary that refers to a resource. */
export interface ActivityLink {
  marker: string
  resource: ResourceRef
  /**
   * For links to iam Users (resource `{apiGroup: 'iam.miloapis.com', kind:
   * 'User'}`): the user's self-asserted display name, populated server-side
   * and possibly missing. The `marker` stays the verified email.
   */
  displayName?: string
}

export interface ActivityTenant {
  type: string
  name: string
}

export interface FieldChange {
  field: string
  old?: string
  new?: string
}

export interface ActivityOrigin {
  type: 'audit' | 'event' | (string & {})
  id: string
}

export interface ActivitySource {
  planeType?: string
  cluster?: string
  region?: string
  city?: string
}

export interface ActivitySpec {
  summary: string
  changeSource: ChangeSource | (string & {})
  actor: ActivityActor
  resource: ResourceRef
  links?: ActivityLink[]
  /**
   * How the change was made, as reported by the client (NOT verified):
   * `type` is the interface, `client` a short sanitised client name
   * (e.g. `datumctl`, `kubectl`, `datum-network-mcp`, `go-http-client`).
   */
  interface?: ActivityInterface
  /** Other resources the source record references (e.g. an event's related object). */
  related?: ResourceRef[]
  tenant?: ActivityTenant
  changes?: FieldChange[]
  origin?: ActivityOrigin
  source?: ActivitySource
}

export interface Activity {
  apiVersion?: string
  kind?: string
  metadata: {
    name: string
    namespace?: string
    uid?: string
    creationTimestamp?: string
    resourceVersion?: string
  }
  spec: ActivitySpec
}

/** POST body/response of `activityqueries` (ephemeral). */
export interface ActivityQuerySpec {
  startTime: string
  endTime: string
  search?: string
  filter?: string
  limit?: number
  continue?: string
}

export interface ActivityQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'ActivityQuery'
  spec: ActivityQuerySpec
  status?: {
    results?: Activity[]
    continue?: string
    effectiveStartTime?: string
    effectiveEndTime?: string
  }
}

export interface ActivityFacetValue {
  value: string
  count: number
}

export interface ActivityFacetQuery {
  apiVersion: 'activity.miloapis.com/v1alpha1'
  kind: 'ActivityFacetQuery'
  spec: {
    timeRange?: { start?: string, end?: string }
    filter?: string
    facets: { field: string, limit?: number }[]
  }
  status?: { facets?: { field: string, values?: ActivityFacetValue[] }[] }
}

export type ActivityWatchEventType = 'ADDED' | 'MODIFIED' | 'DELETED' | 'BOOKMARK' | 'ERROR'

export interface ActivityWatchEvent<T = Activity> {
  type: ActivityWatchEventType
  object: T
}

// --- View inputs --------------------------------------------------------------

/**
 * Whose activity a feed shows. Scopes are not hierarchical: an org feed does
 * not include its projects' activity. `platform` reads the aggregated API at
 * the server root (staff tooling).
 */
export type ActivityScope
  = | { type: 'project', projectId: string }
    | { type: 'org', orgId: string }
    | { type: 'user', userId: string }
    | { type: 'platform' }

/**
 * Relative (`now-7d`, `now`) or RFC3339 bounds, passed straight to the API.
 * A missing `end` means "until now", which is the only kind of range live
 * updates make sense for.
 */
export interface ActivityTimeRange {
  start: string
  end?: string
}

/** Scopes a feed to one resource (or a family of resources by name prefix). */
export interface ActivityResourceFilter {
  /** API group; `''` is the core group, undefined matches any group. */
  apiGroup?: string
  kind?: string
  name?: string
  namespace?: string
  /**
   * Resource UID. When set it identifies the resource on its own and the
   * other fields are ignored.
   */
  uid?: string
  /** How `name` matches. `prefix` also catches children named `<name>-…`. Default `exact`. */
  match?: 'exact' | 'prefix'
  /**
   * With `uid`: also include activities that merely reference the resource
   * (related objects and summary links), via `spec.relatedUIDs`. Default true.
   */
  includeRelated?: boolean
}

/** Verbs a user can filter by. Activities carry no verb field; see `detectVerb`. */
export type FilterableVerb = 'create' | 'update' | 'delete'

/** Facet fields that support "Only this" / "Exclude". */
export type ActivityFacetField = 'verbs' | 'kinds' | 'actors' | 'names' | 'interfaces'

export interface ActivityFilterExclusions {
  verbs?: FilterableVerb[]
  kinds?: string[]
  actors?: string[]
  names?: string[]
  interfaces?: string[]
}

/** User-adjustable filters. Every field is ANDed; values within a field are ORed. */
export interface ActivityFilters {
  /** Default `'all'`. */
  changeSource?: ChangeSource | 'all'
  /** Full-text search on summaries (server-side only). */
  search?: string
  verbs?: FilterableVerb[]
  kinds?: string[]
  /** Actor names (`spec.actor.name`). */
  actors?: string[]
  /** Resource names (`spec.resource.name`, exact). */
  names?: string[]
  /** Interface types (`spec.interface.type`, client-reported). */
  interfaces?: string[]
  /** Values to exclude, per field; generated as `!(…)` in CEL. */
  exclude?: ActivityFilterExclusions
}

// --- Transport ------------------------------------------------------------------

export interface ActivityRequestOptions {
  /** Aborted when the feed's inputs change, it unmounts, or a request is superseded. */
  signal: AbortSignal
}

/** One page of an activity query, newest first. */
export interface ActivityListRequest {
  scope: ActivityScope
  /** The full CEL filter, already built (see `buildActivityCel`). */
  filter?: string
  /** Full-text search, trimmed. */
  search?: string
  /** Relative (`now-7d`) or RFC3339. */
  startTime: string
  /** Relative (`now`) or RFC3339. */
  endTime: string
  limit: number
  /** Continue token from the previous page. */
  continue?: string
}

export interface ActivityListResult {
  items: Activity[]
  /** Present while more pages exist. */
  continue?: string
}

export interface ActivityWatchRequest {
  scope: ActivityScope
  /**
   * Field selector for the stream. Only `spec.changeSource` works today (see
   * `activityWatchFieldSelector`); every streamed item is re-checked
   * client-side either way.
   */
  fieldSelector?: string
  /** Resume after this resourceVersion (the last streamed item's). */
  resourceVersion?: string
  /**
   * Call once the stream is open. The server sends nothing until an activity
   * arrives, so this is the only "connected" signal. If a client never calls
   * it, the first event counts instead.
   */
  onOpen?: () => void
}

export interface ActivityFacetsRequest {
  scope: ActivityScope
  /** Field paths, e.g. `spec.resource.kind`. */
  fields: string[]
  filter?: string
  startTime: string
  endTime: string
  /** Most values per field. */
  limit?: number
}

/** Distinct values with counts, keyed by field path. */
export type ActivityFacetsResult = Record<string, ActivityFacetValue[]>

/**
 * How the feed reaches the Activity API. `createActivityHttpClient` implements
 * it over HTTP; hosts with their own transport (or tests) implement it
 * directly. Errors with a numeric `status` (like `ActivityApiError`) are
 * treated as HTTP errors: 4xx are not retried, 401/403 stop the live stream.
 */
export interface ActivityClient {
  list: (request: ActivityListRequest, options: ActivityRequestOptions) => Promise<ActivityListResult>
  /** Stream new activities. Without it the feed has no live mode. */
  watch?: (request: ActivityWatchRequest, options: ActivityRequestOptions) => AsyncIterable<ActivityWatchEvent>
  /** Distinct field values for filter options. */
  facets?: (request: ActivityFacetsRequest, options: ActivityRequestOptions) => Promise<ActivityFacetsResult>
}

/**
 * State of the live stream.
 * - `off`: live not requested, not possible (closed range, user scope, no
 *   `watch`), or waiting for the first page.
 * - `connecting` / `live` / `reconnecting`: as named; an idle close by a proxy
 *   reconnects quietly and stays `live`.
 * - `error`: gave up after repeated failures.
 * - `unavailable`: the server refused the watch (401/403).
 */
export type ActivityLiveStatus = 'off' | 'connecting' | 'live' | 'reconnecting' | 'error' | 'unavailable'
