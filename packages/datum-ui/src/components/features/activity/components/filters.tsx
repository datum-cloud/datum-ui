'use client'

import type { EnumFilterField, FilterOption, FilterRule, FilterRuleSet } from '../../filter-builder'
import type { ActivityClient, ActivityFacetField, ActivityFacetValue } from '../types'
import type { ActivityFilterControl } from './types'
import { ChevronDown, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Icon } from '../../../icons/icon-wrapper'
import { useChipMotion } from '../../_shared'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../../dropdown'
import { FilterBuilder } from '../../filter-builder'
import { useActivityFacets } from '../hooks/use-activity-facets'
import { isSystemActorName, SYSTEM_ACTOR_LABEL } from '../utils/actor-kind'
import {
  activityFiltersToRules,
  activitySelectionKey,
  applyActivityRules,
  syncActivityRules,
} from '../utils/filter-rules'
import { ACTIVITY_FACET_FIELDS, ACTIVITY_FACET_PATHS, compactActivityExclusions } from '../utils/filters'
import { filterButtonIn, focusableNeighbour } from '../utils/focus'
import { interfaceName } from '../utils/interface'
import { ownValue } from '../utils/own'
import { shortActorName } from '../utils/summary'
import { ACTIVITY_TIME_PRESETS, activityTimePreset, activityTimeRangeLabel } from '../utils/time-range'
import { FILTERABLE_VERBS, VERB_LABELS } from '../utils/verb'
import { useActivity, useActivityStable, useRegisterPart } from './context'

/** Stands in when Root has only a precomputed feed; the facet hooks stay disabled. */
const NO_CLIENT: ActivityClient = { list: () => Promise.resolve({ items: [] }) }

const ALL_CONTROLS: readonly ActivityFilterControl[] = ['verb', 'kind', 'actor', 'interface', 'changeSource']

const FIELD_LABELS: Record<ActivityFacetField, string> = {
  verbs: 'Action',
  kinds: 'Resource type',
  actors: 'Actor',
  names: 'Resource',
  interfaces: 'Interface',
}

/**
 * The controls that are a field of the Filter button, and the filter each
 * edits. (`changeSource` is not one: it is the "Show system activity" switch
 * in the display options. Resource names have no list to pick from; rows
 * filter by them with "Only this" / "Exclude".)
 */
const CONTROL_FIELD: Partial<Record<ActivityFilterControl, ActivityFacetField>> = {
  verb: 'verbs',
  kind: 'kinds',
  actor: 'actors',
  interface: 'interfaces',
}

/** Shown in a field's value list when the range has nothing to offer. */
const EMPTY_HINT: Partial<Record<ActivityFacetField, string>> = {
  kinds: 'No resource types in this range',
  actors: 'No actors in this range',
  interfaces: 'No interfaces in this range',
}

const VERB_OPTIONS: FilterOption[] = FILTERABLE_VERBS.map(verb => ({ value: verb, label: VERB_LABELS[verb] }))

const BUILDER_LABELS = {
  // The option list is the facets, so "searching" here means they are loading.
  searching: 'Loading…',
  // The × beside Filter removes its rows only; "Clear filters" after the
  // chips removes everything, so the two need different names.
  clearFilters: 'Clear filter rules',
}

/** `ActivityFilters` joins everything with AND. */
const AND_ONLY = ['and'] as const

function toOptions(
  values: readonly ActivityFacetValue[] | undefined,
  label: (v: string) => string = v => v,
  description?: (v: string) => string | undefined,
): FilterOption[] {
  return (values ?? [])
    .filter(v => v.value)
    .map(v => ({ value: v.value, label: label(v.value), description: description?.(v.value), count: v.count }))
}

/**
 * A known display name, or the short form of the actor name. Platform
 * automation is "Datum" unless staff asked for detail.
 */
function actorOptionLabel(value: string, actorNames: Readonly<Record<string, string>>, systemDetails: boolean, systemActors?: ReadonlySet<string>): string {
  if (!systemDetails && isSystemActorName(value, systemActors))
    return SYSTEM_ACTOR_LABEL
  return ownValue(actorNames, value) ?? shortActorName(value)
}

/**
 * Actor options: the value is the full actor name; the label is a person's
 * display name or a controller's short name, with the full name (the email,
 * `compute.datumapis.com/instance-controller`) beneath whenever they differ.
 */
function actorFacetOptions(
  values: readonly ActivityFacetValue[] | undefined,
  actorNames: Readonly<Record<string, string>>,
  systemDetails: boolean,
  systemActors: ReadonlySet<string>,
): FilterOption[] {
  // Without detail, automation isn't listed controller by controller: the
  // "Show system activity" switch (`changeSource`) shows or hides it as a whole.
  const shown = systemDetails ? values : values?.filter(v => !isSystemActorName(v.value, systemActors))
  const label = (v: string) => actorOptionLabel(v, actorNames, systemDetails, systemActors)
  return toOptions(shown, label, v => (label(v) === v ? undefined : v))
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

export interface ActivityFiltersProps {
  /**
   * Which attributes the Filter button offers, in order. Attributes with a
   * locked filter are left out. Default: action, resource type, actor,
   * interface. (`changeSource` is not a filter field: in a `Toolbar` it
   * decides whether the display options offer "Show system activity".)
   */
  controls?: readonly ActivityFilterControl[]
  className?: string
}

/**
 * The "Filter" button: rows reading `Where [Actor] [is any of] [Alice, Ben]`,
 * all joined by "and". Fields are Action, Resource type, Actor and Interface;
 * each offers "is any of" and "is none of" over a searchable list of values
 * with counts. The values come from `client.facets` for the feed's fixed
 * scope and range, or from the loaded activities when the client has none.
 *
 * The rows are a view over Root's `filters`: an "is any of" row is that
 * field's list (`filters.kinds`), an "is none of" row its exclusions
 * (`filters.exclude.kinds`). Mounting it also turns on the rows' "Only this"
 * / "Exclude" menus.
 */
export function ActivityFilterControls({ controls = ALL_CONTROLS, className }: ActivityFiltersProps) {
  useRegisterPart('filters')
  const { client, scope, resource, extra, lockedFilters, timeRange, filters, setFilters, feed, actorNames, systemActorNames } = useActivity()
  const { showSystemDetails } = useActivityStable()
  const [open, setOpen] = useState(false)
  // The finished rows while the editor is open. They can hold what the
  // filters can't: two rows on the same field and operator. (Unfinished rows
  // are the builder's own state.)
  const [draft, setDraft] = useState<FilterRule[]>([])

  const wants = (control: ActivityFilterControl) => {
    const field = CONTROL_FIELD[control]
    return field !== undefined && controls.includes(control) && lockedFilters?.[field] === undefined
  }
  const wantsKind = wants('kind')
  const wantsActor = wants('actor')
  const wantsInterface = wants('interface')

  const facetClient = client ?? NO_CLIENT
  const hasServerFacets = !!client?.facets
  const facets = useActivityFacets({
    client: facetClient,
    scope,
    fields: [...(wantsKind ? [ACTIVITY_FACET_PATHS.kind] : []), ...(wantsActor ? [ACTIVITY_FACET_PATHS.actor] : [])],
    resource,
    lockedFilters,
    extra,
    timeRange,
    enabled: hasServerFacets,
  })
  // `spec.interface.type` is newer than some deployed backends: ask for it on
  // its own and hide the Interface filter if the server rejects it.
  const interfaceFacet = useActivityFacets({
    client: facetClient,
    scope,
    fields: wantsInterface ? [ACTIVITY_FACET_PATHS.interface] : [],
    resource,
    lockedFilters,
    extra,
    timeRange,
    enabled: hasServerFacets,
  })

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

  // The fields on offer, in `controls` order, as a string so the memos below
  // don't rerun for a `controls` array written inline.
  const offered = controls
    .filter(wants)
    .filter(control => !(control === 'interface' && interfaceFacet.error))
    .map(control => CONTROL_FIELD[control]!)
    .join(',')
  const fieldIds = useMemo(() => (offered ? offered.split(',') as ActivityFacetField[] : []), [offered])
  const loading = facets.isLoading || interfaceFacet.isLoading
  const fields = useMemo(() => {
    const options: Partial<Record<ActivityFacetField, FilterOption[]>> = {
      verbs: VERB_OPTIONS,
      kinds: toOptions(values[ACTIVITY_FACET_PATHS.kind]),
      actors: actorFacetOptions(values[ACTIVITY_FACET_PATHS.actor], actorNames, showSystemDetails, systemActorNames),
      interfaces: toOptions(values[ACTIVITY_FACET_PATHS.interface], interfaceName),
    }
    const labelOf: Partial<Record<ActivityFacetField, (v: string) => string>> = {
      verbs: v => ownValue<string>(VERB_LABELS, v) ?? v,
      actors: v => actorOptionLabel(v, actorNames, showSystemDetails, systemActorNames),
      interfaces: interfaceName,
    }
    return fieldIds.map((field): EnumFilterField => {
      const listed = options[field] ?? []
      // A picked value stays listed, under its display name, even when the
      // facets no longer return it, so it can always be unticked.
      const known = new Set(listed.map(o => o.value))
      const picked = [...new Set([...(filters[field] ?? []), ...(filters.exclude?.[field] ?? [])])]
        .filter(v => !known.has(v))
        .map(v => ({ value: v, label: labelOf[field]?.(v) ?? v }))
      return {
        id: field,
        label: FIELD_LABELS[field],
        type: 'enum',
        options: picked.length ? [...listed, ...picked] : listed,
        isSearching: field !== 'verbs' && loading,
        emptyHint: EMPTY_HINT[field],
      }
    })
  }, [fieldIds, values, actorNames, systemActorNames, showSystemDetails, filters, loading])

  // The filters changed under the open editor (a chip removed, the back
  // button): bring its rows in line, unless they already say the same.
  const selectionKey = activitySelectionKey(filters, fieldIds)
  const [seenKey, setSeenKey] = useState(selectionKey)
  const keyOf = (rules: readonly FilterRule[]) => activitySelectionKey(applyActivityRules({}, rules, fieldIds), fieldIds)
  if (seenKey !== selectionKey) {
    setSeenKey(selectionKey)
    if (open && keyOf(draft) !== selectionKey)
      setDraft(syncActivityRules(draft, filters, fieldIds))
  }

  const value = useMemo<FilterRuleSet>(() => ({
    conjunction: 'and',
    rules: open
      ? draft.filter(rule => (fieldIds as readonly string[]).includes(rule.field))
      : activityFiltersToRules(filters, fieldIds),
  }), [open, draft, filters, fieldIds])

  if (fields.length === 0)
    return null

  return (
    <div className={cn('flex shrink-0', className)} data-slot="activity-filters">
      <FilterBuilder
        fields={fields}
        value={value}
        onChange={(next) => {
          setDraft(next.rules)
          // Only an edit that changes what is selected touches the filters
          // (a new, empty row doesn't).
          if (keyOf(next.rules) !== keyOf(value.rules))
            setFilters(current => applyActivityRules(current, next.rules, fieldIds))
        }}
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next)
            setDraft(value.rules)
        }}
        conjunctions={AND_ONLY}
        labels={BUILDER_LABELS}
        theme="outline"
        size="small"
        align="start"
      />
    </div>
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
 *
 * Removing a chip moves focus to the next chip (or the previous one), and
 * removing the last one, or "Clear filters", to the toolbar's Filter button,
 * so keyboard focus never drops to the page.
 */
export function ActivityActiveFilters({ className }: { className?: string }) {
  const { filters, setFilters, clearFilters, actorNames, systemActorNames, lockedFilters } = useActivity()
  const { showSystemDetails } = useActivityStable()
  const motionProps = useChipMotion()
  const containerRef = useRef<HTMLDivElement>(null)
  // Where focus goes once a removal has rendered: a remaining chip, else the fallback.
  const focusAfterRef = useRef<{ key?: string, fallback: HTMLElement | null } | null>(null)
  useLayoutEffect(() => {
    const target = focusAfterRef.current
    if (!target)
      return
    focusAfterRef.current = null
    const chip = target.key === undefined
      ? undefined
      : [...(containerRef.current?.querySelectorAll<HTMLElement>('[data-chip-key]') ?? [])]
          .find(el => el.dataset.chipKey === target.key)
          ?.querySelector<HTMLElement>('button')
    const next = chip ?? target.fallback
    if (next?.isConnected)
      next.focus()
  })

  /** Focus to restore after a removal: the chip `key` if it's still there, else the Filter button (or the nearest control). */
  const planFocus = (key?: string) => {
    const container = containerRef.current
    if (!container)
      return
    const scope = container.closest('[data-slot="activity-toolbar"]') ?? container.parentElement
    const fallback = filterButtonIn(scope) ?? (scope ? focusableNeighbour(container, scope) : null)
    focusAfterRef.current = { key, fallback }
  }

  const labelFor: Record<ActivityFacetField, (v: string) => string> = {
    verbs: v => ownValue<string>(VERB_LABELS, v) ?? v,
    kinds: v => v,
    actors: v => actorOptionLabel(v, actorNames, showSystemDetails, systemActorNames),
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
    <div ref={containerRef} className={cn('relative flex flex-wrap items-center gap-1.5', className)} data-slot="activity-active-filters">
      <AnimatePresence initial={false} mode="popLayout">
        {chips.map((chip, index) => (
          <motion.div
            key={chip.key}
            {...motionProps}
            data-slot="activity-filter-chip"
            data-chip-key={chip.key}
            className="bg-background inline-flex h-6 max-w-full items-center gap-1 rounded-md border pr-0.5 pl-2 text-xs"
          >
            {chip.label && <span className="text-muted-foreground shrink-0">{chip.label}</span>}
            <span className="text-foreground max-w-48 truncate">{chip.value}</span>
            <button
              type="button"
              aria-label={chip.remove}
              className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
              onClick={() => {
                planFocus((chips[index + 1] ?? chips[index - 1])?.key)
                chip.onRemove()
              }}
            >
              <Icon icon={X} size={12} aria-hidden />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring h-6 cursor-pointer rounded-sm px-1.5 text-xs transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
        onClick={() => {
          planFocus()
          clearFilters()
        }}
      >
        Clear filters
      </button>
    </div>
  )
}
