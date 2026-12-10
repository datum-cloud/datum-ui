/**
 * Feed state ⇄ query string, so a refresh, the back button or a shared link
 * reopens the same view.
 *
 * Rules:
 * - Only this feed's keys are touched; params the app owns are kept.
 * - Each key overrides its default independently; absent keys keep the
 *   default. A present-but-empty list (`kinds=`) means "explicitly none", so
 *   clearing a list that has a non-empty default survives a reload.
 * - Every value is validated: enums are whitelisted, lists de-duplicated and
 *   bounded, time bounds must parse. Unknown values are dropped, so an old or
 *   hand-edited link still opens.
 * - Search text is written as typed (no trimming); it's trimmed only when the
 *   query is built.
 */
import type {
  ActivityFacetField,
  ActivityFilterExclusions,
  ActivityFilters,
  ActivityTimeRange,
  ChangeSource,
} from '../types'
import { ACTIVITY_FACET_FIELDS, compactActivityExclusions } from './filters'
import { isInterfaceType } from './interface'
import { DEFAULT_ACTIVITY_TIME_RANGE, isValidActivityTimeBound } from './time-range'
import { isFilterableVerb } from './verb'

/** The parts of a feed's state that belong in the address bar. */
export interface ActivityUrlState {
  filters: ActivityFilters
  timeRange: ActivityTimeRange
  groupByResource: boolean
  /** Name of the activity whose detail is open. */
  selectedName: string | null
}

export interface ActivityUrlStateOptions {
  /**
   * Prepended to every key, e.g. `activity.` gives `activity.q`. Use it when
   * two feeds share a page, or a key clashes with one the app owns.
   */
  prefix?: string
  /** Filters used when the URL has none; left out of the URL when chosen. Default none. */
  defaultFilters?: ActivityFilters
  /** Range used when the URL has none. Default the last 7 days (`now-7d`). */
  defaultTimeRange?: ActivityTimeRange
  /** Default false. */
  defaultGroupByResource?: boolean
}

/**
 * Query-string keys, before `prefix`. Each list value is its own entry
 * (`kinds=Secret&kinds=Domain`); exclusions use `not_<key>`. Time bounds are
 * written as given: relative (`from=now-24h`) or RFC3339.
 */
export const ACTIVITY_URL_KEYS = {
  search: 'q',
  changeSource: 'source',
  start: 'from',
  end: 'to',
  group: 'group',
  selected: 'activity',
  verbs: 'verbs',
  kinds: 'kinds',
  actors: 'actors',
  names: 'names',
  /** Singular reads better in links. */
  interfaces: 'interface',
  excludePrefix: 'not_',
} as const

const CHANGE_SOURCES: readonly string[] = ['all', 'human', 'system']
const MAX_VALUE_LENGTH = 512
/** Values kept per list from a URL; the rest are ignored (a crafted link can't build a huge query). */
export const MAX_URL_LIST_VALUES = 50

function keysFor(prefix = '') {
  const k = ACTIVITY_URL_KEYS
  const list = (field: ActivityFacetField) => `${prefix}${k[field]}`
  const exclude = (field: ActivityFacetField) => `${prefix}${k.excludePrefix}${k[field]}`
  return {
    search: `${prefix}${k.search}`,
    changeSource: `${prefix}${k.changeSource}`,
    start: `${prefix}${k.start}`,
    end: `${prefix}${k.end}`,
    group: `${prefix}${k.group}`,
    selected: `${prefix}${k.selected}`,
    list,
    exclude,
    filterKeys: [
      `${prefix}${k.search}`,
      `${prefix}${k.changeSource}`,
      ...ACTIVITY_FACET_FIELDS.map(list),
      ...ACTIVITY_FACET_FIELDS.map(exclude),
    ],
  }
}

/** Every key this feed reads or writes, with `prefix` applied. */
export function activityUrlKeys(prefix = ''): string[] {
  const keys = keysFor(prefix)
  return [...keys.filterKeys, keys.start, keys.end, keys.group, keys.selected]
}

function toParams(input: URLSearchParams | string): URLSearchParams {
  return typeof input === 'string' ? new URLSearchParams(input) : input
}

/** De-duplicated, non-empty values, each at most MAX_VALUE_LENGTH and at most MAX_URL_LIST_VALUES of them; verbs and interfaces whitelisted. */
function readList(params: URLSearchParams, key: string, field: ActivityFacetField): string[] | undefined {
  if (!params.has(key))
    return undefined
  const out: string[] = []
  for (const raw of params.getAll(key)) {
    if (!raw || raw.length > MAX_VALUE_LENGTH)
      continue
    if (field === 'verbs' && !isFilterableVerb(raw))
      continue
    if (field === 'interfaces' && !isInterfaceType(raw))
      continue
    if (!out.includes(raw))
      out.push(raw)
    if (out.length >= MAX_URL_LIST_VALUES)
      break
  }
  return out
}

function sameList(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = a ?? []
  const y = b ?? []
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/** Read feed state from a query string; each absent key keeps its default. */
export function parseActivityUrlState(input: URLSearchParams | string, options: ActivityUrlStateOptions = {}): ActivityUrlState {
  const params = toParams(input)
  const keys = keysFor(options.prefix)
  const defaultFilters = options.defaultFilters ?? {}
  const filters: ActivityFilters = { ...defaultFilters }

  const source = params.get(keys.changeSource)
  if (source !== null && CHANGE_SOURCES.includes(source))
    filters.changeSource = source as ChangeSource | 'all'
  if (params.has(keys.search)) {
    const q = params.get(keys.search) ?? ''
    filters.search = q && q.length <= MAX_VALUE_LENGTH ? q : undefined
  }

  const exclude: Record<string, string[] | undefined> = { ...defaultFilters.exclude }
  for (const field of ACTIVITY_FACET_FIELDS) {
    const include = readList(params, keys.list(field), field)
    if (include !== undefined)
      (filters as Record<string, unknown>)[field] = include.length ? include : undefined
    const excluded = readList(params, keys.exclude(field), field)
    if (excluded !== undefined)
      exclude[field] = excluded.length ? excluded : undefined
  }
  const compact = compactActivityExclusions(exclude as ActivityFilterExclusions)
  if (compact)
    filters.exclude = compact
  else
    delete filters.exclude

  const start = params.get(keys.start)
  const end = params.get(keys.end)
  const timeRange: ActivityTimeRange
    = start && isValidActivityTimeBound(start) && (!end || isValidActivityTimeBound(end))
      ? { start, ...(end ? { end } : {}) }
      : (options.defaultTimeRange ?? DEFAULT_ACTIVITY_TIME_RANGE)

  const group = params.get(keys.group)
  const groupByResource = group === '1' ? true : group === '0' ? false : (options.defaultGroupByResource ?? false)

  const selected = params.get(keys.selected)
  return {
    filters,
    timeRange,
    groupByResource,
    selectedName: selected && selected.length <= MAX_VALUE_LENGTH ? selected : null,
  }
}

/**
 * Return a copy of `input` with the given parts of feed state written in.
 * Only the parts present in `state` are touched, and params the app owns are
 * kept. Values equal to the defaults are left out; a list cleared from a
 * non-empty default is written as an empty value (`kinds=`).
 */
export function writeActivityUrlState(
  input: URLSearchParams | string,
  state: Partial<ActivityUrlState>,
  options: ActivityUrlStateOptions = {},
): URLSearchParams {
  const params = new URLSearchParams(toParams(input))
  const keys = keysFor(options.prefix)

  if (state.filters !== undefined) {
    for (const key of keys.filterKeys)
      params.delete(key)
    const filters = state.filters
    const d = options.defaultFilters ?? {}
    if ((filters.search ?? '') !== (d.search ?? ''))
      params.set(keys.search, filters.search ?? '')
    if ((filters.changeSource ?? 'all') !== (d.changeSource ?? 'all'))
      params.set(keys.changeSource, filters.changeSource ?? 'all')
    const writeList = (key: string, values: readonly string[] | undefined, def: readonly string[] | undefined) => {
      if (sameList(values, def))
        return
      if (!values?.length) {
        params.append(key, '')
      }
      else {
        for (const v of new Set(values)) params.append(key, v)
      }
    }
    for (const field of ACTIVITY_FACET_FIELDS) {
      writeList(keys.list(field), filters[field], d[field])
      writeList(keys.exclude(field), filters.exclude?.[field], d.exclude?.[field])
    }
  }

  if (state.timeRange !== undefined) {
    params.delete(keys.start)
    params.delete(keys.end)
    const range = state.timeRange
    const d = options.defaultTimeRange ?? DEFAULT_ACTIVITY_TIME_RANGE
    if (range.start !== d.start || (range.end ?? '') !== (d.end ?? '')) {
      params.set(keys.start, range.start)
      if (range.end)
        params.set(keys.end, range.end)
    }
  }

  if (state.groupByResource !== undefined) {
    params.delete(keys.group)
    if (state.groupByResource !== (options.defaultGroupByResource ?? false))
      params.set(keys.group, state.groupByResource ? '1' : '0')
  }

  if (state.selectedName !== undefined) {
    if (state.selectedName)
      params.set(keys.selected, state.selectedName)
    else
      params.delete(keys.selected)
  }

  return params
}

/**
 * Just this feed's params, as a query string in a fixed key order. It parses
 * to the same state as the full query string and only changes when one of
 * these params does, so it works as a memo key.
 */
export function activityUrlStateKey(input: URLSearchParams | string, options: Pick<ActivityUrlStateOptions, 'prefix'> = {}): string {
  const params = toParams(input)
  const own = new URLSearchParams()
  for (const key of activityUrlKeys(options.prefix)) {
    for (const value of params.getAll(key))
      own.append(key, value)
  }
  return own.toString()
}
