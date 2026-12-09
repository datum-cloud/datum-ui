'use client'

import type { KeyboardEvent } from 'react'
import type { ActivityClient, ActivityFacetField, ActivityFacetValue, ActivityFilters } from '../types'
import type { ActivityFilterControl } from './types'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ListFilter, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Checkbox } from '../../../base/checkbox'
import { Input } from '../../../base/input'
import { Popover, PopoverContent, PopoverTrigger } from '../../../base/popover'
import { Icon } from '../../../icons/icon-wrapper'
import { useChipMotion } from '../../_shared'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../../dropdown'
import { useActivityFacets } from '../hooks/use-activity-facets'
import { STAFF_DISPLAY_NAME } from '../utils/actor-kind'
import { ACTIVITY_FACET_FIELDS, ACTIVITY_FACET_PATHS, compactActivityExclusions } from '../utils/filters'
import { interfaceName } from '../utils/interface'
import { ownValue } from '../utils/own'
import { shortActorName } from '../utils/summary'
import { ACTIVITY_TIME_PRESETS, activityTimePreset, activityTimeRangeLabel } from '../utils/time-range'
import { FILTERABLE_VERBS, VERB_LABELS } from '../utils/verb'
import { useActivity, useRegisterPart } from './context'

/** Stands in when Root has only a precomputed feed; the facet hooks stay disabled. */
const NO_CLIENT: ActivityClient = { list: () => Promise.resolve({ items: [] }) }

const ALL_CONTROLS: readonly ActivityFilterControl[] = ['verb', 'kind', 'actor', 'interface', 'changeSource']

/** Control → the filter key that, when locked, hides it. */
const CONTROL_LOCK: Record<ActivityFilterControl, keyof ActivityFilters> = {
  changeSource: 'changeSource',
  verb: 'verbs',
  kind: 'kinds',
  actor: 'actors',
  interface: 'interfaces',
}

const FIELD_LABELS: Record<ActivityFacetField, string> = {
  verbs: 'Action',
  kinds: 'Resource type',
  actors: 'Actor',
  names: 'Resource',
  interfaces: 'Interface',
}

const VERB_OPTIONS = FILTERABLE_VERBS.map(verb => ({ value: verb, label: VERB_LABELS[verb] }))

const MODE_OPTIONS: { value: 'include' | 'exclude', label: string }[] = [
  { value: 'include', label: 'Include' },
  { value: 'exclude', label: 'Exclude' },
]

interface FacetOption {
  value: string
  label: string
  /** Muted secondary text, e.g. the email behind a display name. */
  hint?: string
  count?: number
}

// --- building blocks -------------------------------------------------------------

/** A neutral track with the active segment raised; buttons with `aria-pressed`. */
function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Accessible group name. */
  label: string
  options: { value: T, label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="activity-segmented"
      className="bg-muted inline-flex h-7 w-full shrink-0 items-center rounded-md p-0.5"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'focus-visible:ring-ring h-full flex-1 cursor-pointer rounded-sm px-3 text-xs transition-[color,background-color,box-shadow] duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none',
              active ? 'bg-background text-foreground font-medium shadow-xs' : 'text-foreground/70 hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * The values of one attribute: Include / Exclude modes, a search box for
 * long lists, a checkbox per value with its count, and arrow-key movement.
 */
function FacetPanel({
  label,
  options,
  value,
  excluded,
  onChange,
  loading,
  emptyText = 'No options',
}: {
  label: string
  options: FacetOption[]
  value: readonly string[]
  excluded: readonly string[]
  onChange: (include: string[], exclude: string[]) => void
  loading?: boolean
  emptyText?: string
}) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'include' | 'exclude'>(value.length === 0 && excluded.length > 0 ? 'exclude' : 'include')
  const listRef = useRef<HTMLUListElement>(null)
  const included = new Set(value)
  const excludedSet = new Set(excluded)

  // A picked value stays listed even when the options no longer have it, so
  // it can always be unticked.
  const known = new Set(options.map(o => o.value))
  const all: FacetOption[] = [
    ...options,
    ...[...value, ...excluded].filter(v => !known.has(v)).map(v => ({ value: v, label: v })),
  ]
  const q = query.trim().toLowerCase()
  const visible = q
    ? all.filter(o => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q))
    : all

  const toggle = (v: string) => {
    if (mode === 'include') {
      onChange(included.has(v) ? value.filter(x => x !== v) : [...value, v], excluded.filter(x => x !== v))
    }
    else {
      onChange(value.filter(x => x !== v), excludedSet.has(v) ? excluded.filter(x => x !== v) : [...excluded, v])
    }
  }

  const focusOption = (delta: number | 'first') => {
    const boxes = [...(listRef.current?.querySelectorAll<HTMLElement>('[role=checkbox]') ?? [])]
    if (boxes.length === 0)
      return
    const index = boxes.indexOf(document.activeElement as HTMLElement)
    const next = delta === 'first' ? 0 : Math.max(0, Math.min(boxes.length - 1, (index < 0 ? -1 : index) + delta))
    boxes[next]?.focus()
  }
  const onListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusOption(1)
    }
    else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusOption(-1)
    }
    else if (event.key === 'Home') {
      event.preventDefault()
      focusOption('first')
    }
  }
  const checked = (v: string) => (mode === 'include' ? included.has(v) : excludedSet.has(v))

  return (
    <div data-slot="activity-facet-panel">
      <div className="p-1">
        <SegmentedControl label={`${label} filter mode`} options={MODE_OPTIONS} value={mode} onChange={setMode} />
      </div>
      {all.length > 7 && (
        <div className="p-1">
          <Input
            className="h-8 text-xs"
            placeholder={`Find ${label.toLowerCase()}`}
            aria-label={`Find ${label.toLowerCase()}`}
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                focusOption('first')
              }
            }}
          />
        </div>
      )}
      <ul ref={listRef} className="flex max-h-64 flex-col overflow-y-auto" aria-label={label} onKeyDown={onListKeyDown}>
        {loading && all.length === 0 && <li className="text-muted-foreground px-2 py-1.5 text-xs">Loading…</li>}
        {!loading && visible.length === 0 && <li className="text-muted-foreground px-2 py-1.5 text-xs">{emptyText}</li>}
        {visible.map(option => (
          <li key={option.value}>
            <label className="hover:bg-foreground/[0.04] flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm">
              <Checkbox
                aria-label={mode === 'exclude' ? `Exclude ${option.label}` : option.label}
                checked={checked(option.value)}
                onCheckedChange={() => toggle(option.value)}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn('truncate', excludedSet.has(option.value) && 'line-through')}>{option.label}</span>
                {option.hint && <span className="text-muted-foreground truncate text-xs">{option.hint}</span>}
              </span>
              {option.count !== undefined && (
                <span className="text-muted-foreground text-xs tabular-nums">{option.count}</span>
              )}
            </label>
          </li>
        ))}
      </ul>
      {(value.length > 0 || excluded.length > 0) && (
        <div className="mt-1 border-t p-1">
          <Button type="secondary" theme="borderless" size="xs" block onClick={() => onChange([], [])}>
            Clear
            {' '}
            {label.toLowerCase()}
          </Button>
        </div>
      )}
    </div>
  )
}

function toOptions(
  values: readonly ActivityFacetValue[] | undefined,
  label: (v: string) => string = v => v,
  hint?: (v: string) => string | undefined,
): FacetOption[] {
  return (values ?? [])
    .filter(v => v.value)
    .map(v => ({ value: v.value, label: label(v.value), hint: hint?.(v.value), count: v.count }))
}

/** "Datum Support" for staff, a known display name, or the short actor name. */
function actorOptionLabel(value: string, actorNames: Readonly<Record<string, string>>): string {
  if (value === STAFF_DISPLAY_NAME)
    return STAFF_DISPLAY_NAME
  return ownValue(actorNames, value) ?? shortActorName(value)
}

/**
 * Actor options with display names and, for people, the email as a hint.
 * Datum staff appear only as one "Datum Support" option, never by identity:
 * names known to belong to staff (mapped to the role in `actorNames`) are
 * left out unless they are the role name itself.
 */
function actorFacetOptions(values: readonly ActivityFacetValue[] | undefined, actorNames: Readonly<Record<string, string>>): FacetOption[] {
  return toOptions(values, v => actorOptionLabel(v, actorNames), (v) => {
    const name = ownValue(actorNames, v)
    return name && name !== STAFF_DISPLAY_NAME ? v : undefined
  }).filter(o => o.value === STAFF_DISPLAY_NAME || ownValue(actorNames, o.value) !== STAFF_DISPLAY_NAME)
}

/** Distinct values with counts from loaded activities, when the client has no facets. */
function countValues(values: readonly (string | undefined)[]): ActivityFacetValue[] {
  const counts = new Map<string, number>()
  for (const v of values) {
    if (v)
      counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }))
}

// --- public parts ------------------------------------------------------------------

/** Attribute controls, in menu order; `changeSource` is the "Hide system activity" switch. */
const ATTRIBUTES: Partial<Record<ActivityFilterControl, { field: ActivityFacetField, label: string, empty?: string }>> = {
  verb: { field: 'verbs', label: 'Action' },
  kind: { field: 'kinds', label: 'Resource type', empty: 'No resource types in this range' },
  actor: { field: 'actors', label: 'Actor', empty: 'No actors in this range' },
  interface: { field: 'interfaces', label: 'Interface', empty: 'No interfaces in this range' },
}

const MENU_ITEM
  = 'hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.04] flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none'

export interface ActivityFiltersProps {
  /**
   * Which attributes the menu offers, in order. `changeSource` is the "Hide
   * system activity" switch. Controls for locked filters are hidden.
   * Default: action, resource type, actor, interface, change source.
   */
  controls?: readonly ActivityFilterControl[]
  className?: string
}

/**
 * One "Filter" button. Its menu lists the attributes (Action, Resource
 * type, Actor, Interface); picking one shows its values, each with Include
 * or Exclude, and "Hide system activity" sits beneath them. Options come
 * from `client.facets` for the feed's fixed scope and range, or from the
 * loaded activities when the client has none. Mounting it also turns on the
 * rows' "Only this" / "Exclude" menus.
 */
export function ActivityFilterControls({ controls = ALL_CONTROLS, className }: ActivityFiltersProps) {
  useRegisterPart('filters')
  const { client, scope, resource, extra, lockedFilters, timeRange, filters, setFilters, feed, actorNames } = useActivity()
  const [open, setOpen] = useState(false)
  const [attribute, setAttribute] = useState<ActivityFilterControl | null>(null)
  const shown = controls.filter(c => lockedFilters?.[CONTROL_LOCK[c]] === undefined)
  const wants = (c: ActivityFilterControl) => shown.includes(c)

  const fields = [
    ...(wants('kind') ? [ACTIVITY_FACET_PATHS.kind] : []),
    ...(wants('actor') ? [ACTIVITY_FACET_PATHS.actor] : []),
  ]
  const facetClient = client ?? NO_CLIENT
  const facets = useActivityFacets({ client: facetClient, scope, fields, resource, lockedFilters, extra, timeRange, enabled: !!client?.facets })
  // `spec.interface.type` is newer than some deployed backends: ask for it on
  // its own and hide the Interface filter if the server rejects it.
  const interfaceFacet = useActivityFacets({
    client: facetClient,
    scope,
    fields: wants('interface') ? [ACTIVITY_FACET_PATHS.interface] : [],
    resource,
    lockedFilters,
    extra,
    timeRange,
    enabled: !!client?.facets,
  })
  const hasServerFacets = !!client?.facets

  const derived = useMemo(() => hasServerFacets
    ? undefined
    : {
        [ACTIVITY_FACET_PATHS.kind]: countValues(feed.activities.map(a => a.spec?.resource?.kind)),
        [ACTIVITY_FACET_PATHS.actor]: countValues(feed.activities.map(a => a.spec?.actor?.name)),
        [ACTIVITY_FACET_PATHS.interface]: countValues(feed.activities.map(a => a.spec?.interface?.type)),
      }, [hasServerFacets, feed.activities])
  const values = useMemo(
    () => derived ?? { ...facets.facets, ...interfaceFacet.facets },
    [derived, facets.facets, interfaceFacet.facets],
  )
  const options = useMemo<Record<ActivityFacetField, FacetOption[]>>(() => ({
    verbs: VERB_OPTIONS,
    kinds: toOptions(values[ACTIVITY_FACET_PATHS.kind]),
    actors: actorFacetOptions(values[ACTIVITY_FACET_PATHS.actor], actorNames),
    interfaces: toOptions(values[ACTIVITY_FACET_PATHS.interface], interfaceName),
    names: [],
  }), [values, actorNames])

  const setFacet = (field: ActivityFacetField, include: string[], exclude: string[]) =>
    setFilters(current => ({
      ...current,
      [field]: include.length ? include : undefined,
      exclude: compactActivityExclusions({ ...current.exclude, [field]: exclude }),
    }))

  const attributes = shown
    .filter(c => c !== 'changeSource' && !(c === 'interface' && interfaceFacet.error))
    .map(c => ({ control: c, ...ATTRIBUTES[c]! }))
  const picked = (field: ActivityFacetField) => (filters[field]?.length ?? 0) + (filters.exclude?.[field]?.length ?? 0)
  const hidingSystem = filters.changeSource === 'human'
  const current = attribute ? ATTRIBUTES[attribute] : undefined
  const loading = facets.isLoading || interfaceFacet.isLoading

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Reopen on the attribute list.
        if (next)
          setAttribute(null)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="secondary"
          theme="outline"
          size="small"
          className={cn('gap-1.5 font-normal', className)}
          icon={<Icon icon={ListFilter} size={14} aria-hidden />}
          data-slot="activity-filters"
        >
          Filter
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        {current
          ? (
              <>
                <button type="button" className={cn(MENU_ITEM, 'text-muted-foreground mb-0.5 text-xs')} onClick={() => setAttribute(null)}>
                  <Icon icon={ChevronLeft} size={14} aria-hidden />
                  <span className="sr-only">Back to filters. </span>
                  {current.label}
                </button>
                <FacetPanel
                  key={current.field}
                  label={current.label}
                  options={options[current.field]}
                  value={(filters[current.field] ?? []) as string[]}
                  excluded={filters.exclude?.[current.field] ?? []}
                  onChange={(include, exclude) => setFacet(current.field, include, exclude)}
                  loading={current.field !== 'verbs' && loading}
                  emptyText={current.empty}
                />
              </>
            )
          : (
              <ul aria-label="Filter by" className="flex flex-col">
                {attributes.map(item => (
                  <li key={item.control}>
                    <button type="button" className={MENU_ITEM} onClick={() => setAttribute(item.control)}>
                      <span className="flex-1">{item.label}</span>
                      {picked(item.field) > 0 && (
                        <span className="text-muted-foreground text-xs tabular-nums">{picked(item.field)}</span>
                      )}
                      <Icon icon={ChevronRight} size={14} aria-hidden className="text-muted-foreground" />
                    </button>
                  </li>
                ))}
                {wants('changeSource') && (
                  <li className={cn(attributes.length > 0 && 'mt-1 border-t pt-1')}>
                    <button
                      type="button"
                      aria-pressed={hidingSystem}
                      className={MENU_ITEM}
                      onClick={() => setFilters(f => ({ ...f, changeSource: hidingSystem ? 'all' : 'human' }))}
                    >
                      <span className="flex-1">Hide system activity</span>
                      {hidingSystem && <Icon icon={Check} size={14} aria-hidden />}
                    </button>
                  </li>
                )}
              </ul>
            )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * The time range as a dropdown of relative presets (last hour to last 30
 * days). A custom range (from a link, or set by the host) shows as its label.
 */
export function ActivityTimeRange({ className }: { className?: string }) {
  const { timeRange, setTimeRange } = useActivity()
  const preset = activityTimePreset(timeRange)
  const label = activityTimeRangeLabel(timeRange)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="secondary"
          theme="outline"
          size="small"
          aria-label={`Time range: ${label}`}
          className={cn('gap-1.5 font-normal', className)}
          data-slot="activity-time-range"
        >
          {label}
          <Icon icon={ChevronDown} size={14} aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={preset?.key ?? ''}
          onValueChange={(key) => {
            const next = ACTIVITY_TIME_PRESETS.find(p => p.key === key)
            if (next)
              setTimeRange({ start: next.start })
          }}
        >
          {ACTIVITY_TIME_PRESETS.map(p => (
            <DropdownMenuRadioItem key={p.key} value={p.key}>{p.label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface Chip {
  key: string
  /** Quiet prefix, e.g. "Actor" or "Actor is not". */
  label?: string
  value: string
  /** Accessible name of the remove button. */
  remove: string
  onRemove: () => void
}

/**
 * A row of removable chips for what's filtered, with "Clear filters" after
 * the last one. It includes the default "Hide system activity" chip.
 * Renders nothing when no filters are set.
 */
export function ActivityActiveFilters({ className }: { className?: string }) {
  const { filters, setFilters, clearFilters, actorNames, lockedFilters } = useActivity()
  const motionProps = useChipMotion()

  const labelFor: Record<ActivityFacetField, (v: string) => string> = {
    verbs: v => ownValue<string>(VERB_LABELS, v) ?? v,
    kinds: v => v,
    actors: v => actorOptionLabel(v, actorNames),
    names: v => v,
    interfaces: interfaceName,
  }

  const chips: Chip[] = []
  if (filters.search) {
    chips.push({
      key: 'search',
      label: 'Search',
      value: filters.search,
      remove: `Remove search ${filters.search}`,
      onRemove: () => setFilters(current => ({ ...current, search: undefined })),
    })
  }
  for (const field of ACTIVITY_FACET_FIELDS) {
    const name = FIELD_LABELS[field]
    for (const v of (filters[field] ?? []) as string[]) {
      chips.push({
        key: `${field}:${v}`,
        label: name,
        value: labelFor[field](v),
        remove: `Remove ${name.toLowerCase()} ${labelFor[field](v)}`,
        onRemove: () => setFilters((current) => {
          const next = ((current[field] ?? []) as string[]).filter(x => x !== v)
          return { ...current, [field]: next.length ? next : undefined }
        }),
      })
    }
    for (const v of filters.exclude?.[field] ?? []) {
      chips.push({
        key: `not-${field}:${v}`,
        label: `${name} is not`,
        value: labelFor[field](v),
        remove: `Remove ${name.toLowerCase()} is not ${labelFor[field](v)}`,
        onRemove: () => setFilters(current => ({
          ...current,
          exclude: compactActivityExclusions({ ...current.exclude, [field]: (current.exclude?.[field] ?? []).filter(x => x !== v) }),
        })),
      })
    }
  }
  // The change source, unless the host locked it (then it isn't the reader's to remove).
  const source = lockedFilters?.changeSource === undefined ? (filters.changeSource ?? 'all') : 'all'
  if (source !== 'all') {
    const value = source === 'human' ? 'Hide system activity' : 'System activity only'
    chips.push({
      key: 'source',
      value,
      remove: `Remove ${value.toLowerCase()}`,
      onRemove: () => setFilters(current => ({ ...current, changeSource: 'all' })),
    })
  }

  if (chips.length === 0)
    return null

  return (
    <div className={cn('relative flex flex-wrap items-center gap-1.5', className)} data-slot="activity-active-filters">
      <AnimatePresence initial={false} mode="popLayout">
        {chips.map(chip => (
          <motion.div
            key={chip.key}
            {...motionProps}
            data-slot="activity-filter-chip"
            className="bg-background inline-flex h-6 max-w-full items-center gap-1 rounded-md border pr-0.5 pl-2 text-xs"
          >
            {chip.label && <span className="text-muted-foreground shrink-0">{chip.label}</span>}
            <span className="text-foreground max-w-48 truncate">{chip.value}</span>
            <button
              type="button"
              aria-label={chip.remove}
              className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
              onClick={chip.onRemove}
            >
              <Icon icon={X} size={12} aria-hidden />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring h-6 cursor-pointer rounded-sm px-1.5 text-xs transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
        onClick={clearFilters}
      >
        Clear filters
      </button>
    </div>
  )
}
