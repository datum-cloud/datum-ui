/**
 * Filters → CEL (server) and → predicate (client, for streamed items). The two
 * must agree: an item the server would return for a query is exactly an item
 * `matchActivity` accepts for the same inputs, or the feed would show live
 * arrivals a refresh then drops (or hide ones it would show).
 *
 * Supported CEL fields: see internal/cel/activity_filter.go in
 * milo-os/activity. Strings are single-quoted with backslash/quote escaping.
 */
import type {
  Activity,
  ActivityFacetField,
  ActivityFilterExclusions,
  ActivityFilters,
  ActivityResourceFilter,
  ActivityTimeRange,
  FilterableVerb,
} from '../types'
import { celString } from './cel'
import { inTimeRange } from './time-range'
import { summaryHasVerb, verbCel } from './verb'

/** Inputs shared by `buildActivityCel` and `matchActivity`. */
export interface ActivityQueryInput {
  /** Limit to one resource (or a family by name prefix). */
  resource?: ActivityResourceFilter
  filters?: ActivityFilters
  /** Extra raw CEL, ANDed with everything else. */
  extra?: string
}

const FIELD_CEL: Record<Exclude<ActivityFacetField, 'verbs'>, string> = {
  kinds: 'spec.resource.kind',
  actors: 'spec.actor.name',
  names: 'spec.resource.name',
  interfaces: 'spec.interface.type',
}

/** Facet fields in the order their CEL clauses are written. */
export const ACTIVITY_FACET_FIELDS: readonly ActivityFacetField[] = ['verbs', 'kinds', 'actors', 'names', 'interfaces']

/**
 * What a feed shows until someone changes it: changes made by people.
 * Controller and service-account activity is hidden by default (it is most
 * of the volume and rarely what a reader is after) and one click away.
 */
export const DEFAULT_ACTIVITY_FILTERS: ActivityFilters = { changeSource: 'human' }

/** Field paths for `ActivityFacetQuery` (filter options). */
export const ACTIVITY_FACET_PATHS = {
  kind: 'spec.resource.kind',
  actor: 'spec.actor.name',
  interface: 'spec.interface.type',
} as const

function anyOf(conditions: string[]): string {
  return conditions.length === 1 ? conditions[0]! : `(${conditions.join(' || ')})`
}

function fieldCel(field: ActivityFacetField, values: string[]): string {
  if (field === 'verbs')
    return anyOf(values.flatMap(v => verbCel(v as FilterableVerb)))
  return anyOf(values.map(v => `${FIELD_CEL[field]} == ${celString(v)}`))
}

/** Value of a facet field on an activity (verbs are checked separately). */
function fieldValue(activity: Activity, field: Exclude<ActivityFacetField, 'verbs'>): string | undefined {
  const spec = activity.spec
  if (field === 'kinds')
    return spec.resource?.kind
  if (field === 'actors')
    return spec.actor?.name
  if (field === 'interfaces')
    return spec.interface?.type
  return spec.resource?.name
}

function fieldMatches(activity: Activity, field: ActivityFacetField, values: string[]): boolean {
  if (field === 'verbs')
    return values.some(v => summaryHasVerb(activity.spec.summary, v as FilterableVerb))
  const value = fieldValue(activity, field)
  return value !== undefined && values.includes(value)
}

/** CEL clauses (ANDed) for a resource filter. */
export function activityResourceCel(resource: ActivityResourceFilter): string[] {
  if (resource.uid) {
    return resource.includeRelated === false
      ? [`spec.resource.uid == ${celString(resource.uid)}`]
      : [`${celString(resource.uid)} in spec.relatedUIDs`]
  }
  const out: string[] = []
  if (resource.apiGroup !== undefined)
    out.push(`spec.resource.apiGroup == ${celString(resource.apiGroup)}`)
  if (resource.kind)
    out.push(`spec.resource.kind == ${celString(resource.kind)}`)
  if (resource.namespace)
    out.push(`spec.resource.namespace == ${celString(resource.namespace)}`)
  if (resource.name) {
    out.push(
      resource.match === 'prefix'
        ? `spec.resource.name.startsWith(${celString(resource.name)})`
        : `spec.resource.name == ${celString(resource.name)}`,
    )
  }
  return out
}

/** CEL clauses (ANDed) for user filters. `search` is not CEL; it goes in the query's `search`. */
export function activityFiltersCel(filters: ActivityFilters): string[] {
  const out: string[] = []
  if (filters.changeSource && filters.changeSource !== 'all')
    out.push(`spec.changeSource == ${celString(filters.changeSource)}`)
  for (const field of ACTIVITY_FACET_FIELDS) {
    const include = filters[field]
    if (include?.length)
      out.push(fieldCel(field, include))
  }
  for (const field of ACTIVITY_FACET_FIELDS) {
    const exclude = filters.exclude?.[field]
    if (exclude?.length)
      out.push(`!(${fieldCel(field, exclude)})`)
  }
  return out
}

/** The full CEL expression for a feed, or undefined when nothing filters. */
export function buildActivityCel(input: ActivityQueryInput): string | undefined {
  const parts = [
    ...(input.resource ? activityResourceCel(input.resource) : []),
    ...(input.filters ? activityFiltersCel(input.filters) : []),
    ...(input.extra?.trim() ? [`(${input.extra.trim()})`] : []),
  ]
  return parts.length ? parts.join(' && ') : undefined
}

/**
 * Field selector for the watch: `spec.changeSource` only.
 *
 * The server also accepts spec.resource.apiGroup / spec.resource.kind, but
 * they never match today: the watcher builds its NATS subject with dots in
 * the API group replaced by `_` (internal/watch/watcher.go buildSubject)
 * while the processor publishes the raw dotted group
 * (internal/activityprocessor/processor.go), which also shifts the kind
 * token. Until that is fixed server-side, apiGroup/kind are filtered
 * client-side by `matchActivity` like every other field.
 */
export function activityWatchFieldSelector(input: { filters?: ActivityFilters }): string | undefined {
  const source = input.filters?.changeSource
  return source && source !== 'all' ? `spec.changeSource=${source}` : undefined
}

function relatedUids(activity: Activity): Set<string> {
  const uids = new Set<string>()
  const { spec } = activity
  if (spec.resource?.uid)
    uids.add(spec.resource.uid)
  for (const r of spec.related ?? []) {
    if (r.uid)
      uids.add(r.uid)
  }
  for (const l of spec.links ?? []) {
    if (l.resource?.uid)
      uids.add(l.resource.uid)
  }
  return uids
}

/**
 * Client-side check of an activity against a feed's inputs (used for
 * streamed items). `unknown` means it passed every structured filter but a
 * raw CEL `extra` filter or a full-text `search` also applies, which only the
 * server can evaluate: refetch rather than insert.
 */
export function matchActivity(
  activity: Activity,
  input: ActivityQueryInput & {
    /** Items outside the range never match (late-published watch items). */
    timeRange?: ActivityTimeRange
  },
): 'match' | 'no-match' | 'unknown' {
  const { spec } = activity
  if (!spec)
    return 'no-match'
  if (input.timeRange && !inTimeRange(activity.metadata?.creationTimestamp, input.timeRange))
    return 'no-match'
  const { resource, filters } = input

  if (resource) {
    if (resource.uid) {
      const ok = resource.includeRelated === false
        ? spec.resource?.uid === resource.uid
        : relatedUids(activity).has(resource.uid)
      if (!ok)
        return 'no-match'
    }
    else {
      if (resource.apiGroup !== undefined && (spec.resource?.apiGroup ?? '') !== resource.apiGroup)
        return 'no-match'
      if (resource.kind && spec.resource?.kind !== resource.kind)
        return 'no-match'
      if (resource.namespace && spec.resource?.namespace !== resource.namespace)
        return 'no-match'
      if (resource.name) {
        const name = spec.resource?.name ?? ''
        const ok = resource.match === 'prefix' ? name.startsWith(resource.name) : name === resource.name
        if (!ok)
          return 'no-match'
      }
    }
  }

  if (filters) {
    if (filters.changeSource && filters.changeSource !== 'all' && spec.changeSource !== filters.changeSource)
      return 'no-match'
    for (const field of ACTIVITY_FACET_FIELDS) {
      const include = filters[field]
      if (include?.length && !fieldMatches(activity, field, include))
        return 'no-match'
      const exclude = filters.exclude?.[field]
      if (exclude?.length && fieldMatches(activity, field, exclude))
        return 'no-match'
    }
  }

  if (input.extra?.trim() || filters?.search?.trim())
    return 'unknown'
  return 'match'
}

/**
 * Merge user filters with locked ones. Locked values always win; exclusions
 * merge per field, so the locked ones are always present and the user's are
 * added on top (a locked `exclude.kinds` doesn't wipe the user's
 * `exclude.actors`).
 */
export function mergeActivityFilters(user: ActivityFilters, locked?: ActivityFilters): ActivityFilters {
  if (!locked)
    return user
  const out: ActivityFilters = { ...user }
  for (const key of Object.keys(locked) as (keyof ActivityFilters)[]) {
    if (key !== 'exclude' && locked[key] !== undefined)
      (out as Record<string, unknown>)[key] = locked[key]
  }
  if (locked.exclude) {
    const exclude: ActivityFilterExclusions = {}
    for (const field of ACTIVITY_FACET_FIELDS) {
      const values = [...(locked.exclude[field] ?? []), ...(user.exclude?.[field] ?? [])]
      if (values.length)
        (exclude as Record<string, string[]>)[field] = [...new Set(values)]
    }
    out.exclude = compactActivityExclusions(exclude)
  }
  return out
}

/** Number of user-set filters, for "Clear filters (n)". */
export function activityFilterCount(filters: ActivityFilters): number {
  let n = 0
  if (filters.search?.trim())
    n++
  if (filters.verbs?.length)
    n++
  if (filters.kinds?.length)
    n++
  if (filters.actors?.length)
    n++
  if (filters.names?.length)
    n++
  if (filters.interfaces?.length)
    n++
  for (const field of ACTIVITY_FACET_FIELDS) {
    if (filters.exclude?.[field]?.length)
      n++
  }
  return n
}

/** Drop empty exclusion lists; undefined when nothing is excluded. */
export function compactActivityExclusions(exclude: ActivityFilterExclusions | undefined): ActivityFilterExclusions | undefined {
  if (!exclude)
    return undefined
  const out: ActivityFilterExclusions = {}
  for (const field of ACTIVITY_FACET_FIELDS) {
    const list = exclude[field]
    if (list?.length)
      (out as Record<string, string[]>)[field] = list
  }
  return Object.keys(out).length ? out : undefined
}

/**
 * "Only this" / "Exclude" for one value: `only` replaces the field's
 * selection with just this value (and un-excludes it); `exclude` adds it to
 * the exclusions (and removes it from the selection).
 */
export function applyActivityFilterAction(
  filters: ActivityFilters,
  action: 'only' | 'exclude',
  field: ActivityFacetField,
  value: string,
): ActivityFilters {
  const exclude: Record<string, string[] | undefined> = { ...filters.exclude }
  const without = (list: readonly string[] | undefined) => {
    const next = (list ?? []).filter(v => v !== value)
    return next.length ? next : undefined
  }
  if (action === 'only') {
    exclude[field] = without(exclude[field])
    return { ...filters, [field]: [value], exclude: compactActivityExclusions(exclude) }
  }
  exclude[field] = [...(exclude[field] ?? []).filter(v => v !== value), value]
  return { ...filters, [field]: without(filters[field]), exclude: compactActivityExclusions(exclude) }
}
