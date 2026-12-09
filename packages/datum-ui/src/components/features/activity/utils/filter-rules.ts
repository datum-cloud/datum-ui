/**
 * `ActivityFilters` ⇄ filter-builder rules. `ActivityFilters` stays the
 * source of truth (it drives the CEL, the URL and the chips); the Filter
 * button's rule rows are a view over it:
 *
 *   filters.kinds = ['Secret']          ⇄  Resource type · is any of · Secret
 *   filters.exclude.actors = ['a@b.c']  ⇄  Actor · is none of · a@b.c
 *
 * Every rule is ANDed and each field holds one include and one exclude list,
 * so two rules on the same field and operator merge into one list.
 */
import type { FilterRule } from '../../filter-builder/types'
import type { ActivityFacetField, ActivityFilters } from '../types'
import { nextRuleId } from '../../filter-builder/utils/rules'
import { ACTIVITY_FACET_FIELDS, compactActivityExclusions } from './filters'
import { isFilterableVerb } from './verb'

type RuleOperator = 'anyOf' | 'noneOf'

/** Include and exclude lists per field: what a set of rules selects. */
export type ActivityRuleSelection = Partial<Record<ActivityFacetField, { include: string[], exclude: string[] }>>

function isFacetField(value: string): value is ActivityFacetField {
  return (ACTIVITY_FACET_FIELDS as readonly string[]).includes(value)
}

/** Values a field can hold: verbs are a closed set, everything else is free text. */
function validValues(field: ActivityFacetField, values: readonly string[]): string[] {
  const unique = [...new Set(values)].filter(Boolean)
  return field === 'verbs' ? unique.filter(isFilterableVerb) : unique
}

/** The id of the rule that stands for one of a field's lists. */
export function activityRuleId(field: ActivityFacetField, op: RuleOperator): string {
  return `${field}.${op}`
}

/**
 * One "is any of" rule per include list and one "is none of" rule per exclude
 * list, in `fields` order. Lists of fields not in `fields` get no rule.
 */
export function activityFiltersToRules(filters: ActivityFilters, fields: readonly ActivityFacetField[]): FilterRule[] {
  const rules: FilterRule[] = []
  for (const field of fields) {
    const include = filters[field]
    if (include?.length)
      rules.push({ id: activityRuleId(field, 'anyOf'), field, op: 'anyOf', value: [...include] })
    const exclude = filters.exclude?.[field]
    if (exclude?.length)
      rules.push({ id: activityRuleId(field, 'noneOf'), field, op: 'noneOf', value: [...exclude] })
  }
  return rules
}

/**
 * What the rules select, per field in `fields`. Rules sharing a field and an
 * operator merge (values de-duplicated, first seen first). Rules on other
 * fields, with other operators, or without values are ignored.
 */
export function activityRuleSelection(rules: readonly FilterRule[], fields: readonly ActivityFacetField[]): ActivityRuleSelection {
  const selection: ActivityRuleSelection = {}
  for (const field of fields)
    selection[field] = { include: [], exclude: [] }
  for (const rule of rules) {
    if (!isFacetField(rule.field) || !Array.isArray(rule.value))
      continue
    const lists = selection[rule.field]
    if (!lists)
      continue
    if (rule.op === 'anyOf')
      lists.include.push(...rule.value)
    else if (rule.op === 'noneOf')
      lists.exclude.push(...rule.value)
  }
  for (const field of fields) {
    const lists = selection[field]!
    lists.include = validValues(field, lists.include)
    lists.exclude = validValues(field, lists.exclude)
  }
  return selection
}

/**
 * Write the rules into `filters`: each field in `fields` takes the rules'
 * include and exclude lists (or none). Everything else (search, change
 * source, fields not in `fields`) is kept.
 */
export function applyActivityRules(
  filters: ActivityFilters,
  rules: readonly FilterRule[],
  fields: readonly ActivityFacetField[],
): ActivityFilters {
  const selection = activityRuleSelection(rules, fields)
  const next: Record<string, unknown> = { ...filters }
  const exclude: Record<string, string[] | undefined> = { ...filters.exclude }
  for (const field of fields) {
    const lists = selection[field]!
    next[field] = lists.include.length ? lists.include : undefined
    exclude[field] = lists.exclude.length ? lists.exclude : undefined
  }
  next.exclude = compactActivityExclusions(exclude)
  return next as ActivityFilters
}

/** A stable string for what `filters` selects on `fields`; equal strings, equal selection. */
export function activitySelectionKey(filters: ActivityFilters, fields: readonly ActivityFacetField[]): string {
  return JSON.stringify(fields.map(field => [field, filters[field] ?? [], filters.exclude?.[field] ?? []]))
}

/**
 * Bring the rows being edited in line with `filters` after the filters
 * changed somewhere else (a chip removed, a row's "Only this", the back
 * button). Rows keep their place and their id: the first row on a field and
 * operator takes that list's current values, a repeat of it is emptied (its
 * values now sit in the first), unfinished rows stay, and lists no row shows
 * yet are added at the end.
 */
export function syncActivityRules(
  rules: readonly FilterRule[],
  filters: ActivityFilters,
  fields: readonly ActivityFacetField[],
): FilterRule[] {
  const current = new Map(activityFiltersToRules(filters, fields).map(rule => [rule.id, rule]))
  const out: FilterRule[] = []
  for (const rule of rules) {
    if (!isFacetField(rule.field) || !fields.includes(rule.field) || (rule.op !== 'anyOf' && rule.op !== 'noneOf'))
      continue
    const key = activityRuleId(rule.field, rule.op)
    const match = current.get(key)
    current.delete(key)
    out.push({ ...rule, value: match ? match.value : [] })
  }
  // A row whose field was switched may still carry a list's id.
  const taken = new Set(out.map(rule => rule.id))
  for (const rule of current.values())
    out.push(taken.has(rule.id) ? { ...rule, id: nextRuleId(out) } : rule)
  return out
}
