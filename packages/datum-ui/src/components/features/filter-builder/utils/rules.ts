/**
 * Rule model and matcher behind `FilterBuilder` (`Where field op value` rows
 * joined by one AND / OR). Free of React, so it is unit-testable and usable
 * on a server.
 */
import type {
  FilterField,
  FilterFieldShape,
  FilterFieldType,
  FilterOperator,
  FilterRule,
  FilterRuleSet,
  FilterValueKind,
} from '../types'

const DAY_MS = 86_400_000

export const EMPTY_RULE_SET: FilterRuleSet = { conjunction: 'and', rules: [] }

/** Every operator of a field type, in menu order. */
export const OPERATORS: Record<FilterFieldType, readonly FilterOperator[]> = {
  text: ['contains', 'notContains', 'is', 'isEmpty'],
  enum: ['anyOf', 'noneOf'],
  number: ['eq', 'gt', 'lt'],
  date: ['lastDays', 'before', 'after'],
}

/** What each operator's value input looks like; operators sharing a kind keep the value when switched. */
export const VALUE_KIND: Record<FilterOperator, FilterValueKind> = {
  contains: 'text',
  notContains: 'text',
  is: 'text',
  isEmpty: 'none',
  anyOf: 'list',
  noneOf: 'list',
  eq: 'number',
  gt: 'number',
  lt: 'number',
  lastDays: 'days',
  before: 'date',
  after: 'date',
}

export function isFilterOperator(value: string): value is FilterOperator {
  return Object.hasOwn(VALUE_KIND, value)
}

/**
 * The operators a field offers: its own `operators` (those valid for its
 * type, in the order given), or every operator of the type.
 */
export function fieldOperators(field: FilterFieldShape): readonly FilterOperator[] {
  const all = OPERATORS[field.type]
  const own = field.operators?.filter(op => all.includes(op))
  return own?.length ? own : all
}

export function emptyValue(op: FilterOperator): string | string[] {
  return VALUE_KIND[op] === 'list' ? [] : ''
}

/**
 * An id no rule in `rules` uses. Derived from the rules alone (no counter
 * shared across renders or requests), so it is the same on server and client.
 */
export function nextRuleId(rules: readonly FilterRule[]): string {
  const taken = new Set(rules.map(rule => rule.id))
  let n = rules.length
  while (taken.has(`r${n}`))
    n++
  return `r${n}`
}

/** A new, incomplete rule on `field`, with an id unused in `rules`. */
export function blankRule(field: FilterFieldShape, rules: readonly FilterRule[] = []): FilterRule {
  const op = fieldOperators(field)[0]!
  return { id: nextRuleId(rules), field: field.id, op, value: emptyValue(op) }
}

/** The rows an editor opens on: the rules as given, or one blank row when there are none. */
export function seedRules(rules: readonly FilterRule[], firstField: FilterFieldShape | undefined): FilterRule[] {
  if (rules.length > 0 || !firstField)
    return [...rules]
  return [blankRule(firstField)]
}

/** `YYYY-MM-DD` → local midnight, so before / after follow the viewer's calendar day. */
function parseDay(value: string): number {
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d)
    return Number.NaN
  return new Date(y, m - 1, d).getTime()
}

/** Incomplete rules (no value yet) are ignored rather than matching nothing. */
export function isRuleComplete(rule: FilterRule): boolean {
  const kind = VALUE_KIND[rule.op]
  if (kind === 'none')
    return true
  if (kind === 'list')
    return Array.isArray(rule.value) && rule.value.length > 0
  if (typeof rule.value !== 'string')
    return false
  switch (kind) {
    case 'number':
      return rule.value.trim() !== '' && !Number.isNaN(Number(rule.value))
    case 'days':
      return Number(rule.value) > 0
    case 'date':
      return !Number.isNaN(parseDay(rule.value))
    default:
      return rule.value.trim() !== ''
  }
}

/** A string for what a set of rules filters by: its complete rules, in order, without their ids. */
export function rulesSignature(rules: readonly FilterRule[]): string {
  return JSON.stringify(rules.filter(isRuleComplete).map(rule => [rule.field, rule.op, rule.value]))
}

/**
 * Bring the rows being edited in line with rules that changed somewhere else
 * (the host's `value`). Unfinished rows are the editor's own and always stay
 * where they are. A finished row takes the incoming rule with its id, or else
 * one saying the same, and is dropped when neither exists; incoming rules no
 * row shows are added at the end.
 */
export function reconcileRules(rows: readonly FilterRule[], incoming: readonly FilterRule[]): FilterRule[] {
  const unused = incoming.filter(isRuleComplete)
  const take = (matches: (rule: FilterRule) => boolean) => {
    const index = unused.findIndex(matches)
    return index < 0 ? undefined : unused.splice(index, 1)[0]
  }
  const same = (a: FilterRule, b: FilterRule) => rulesSignature([a]) === rulesSignature([b])
  const out: FilterRule[] = []
  for (const row of rows) {
    if (!isRuleComplete(row)) {
      out.push(row)
      continue
    }
    const match = take(rule => rule.id === row.id) ?? take(rule => same(rule, row))
    if (match)
      out.push({ ...match, id: row.id })
  }
  for (const rule of unused)
    out.push(out.some(row => row.id === rule.id) ? { ...rule, id: nextRuleId(out) } : rule)
  return out
}

export function readField<TData>(row: TData, field: Pick<FilterField<TData>, 'id' | 'accessor'>): unknown {
  const accessor = field.accessor ?? field.id
  if (typeof accessor === 'function')
    return accessor(row)
  return accessor
    .split('.')
    .reduce<unknown>((acc, key) => (acc as Record<string, unknown> | null | undefined)?.[key], row)
}

/** A row's value(s) for an enum field, lowercased; array-valued fields yield every entry. */
export function enumValues<TData>(row: TData, field: Pick<FilterField<TData>, 'id' | 'accessor'>): string[] {
  const raw = readField(row, field)
  return (Array.isArray(raw) ? raw : [raw]).map(v => String(v ?? '').toLowerCase())
}

function matchRule<TData>(row: TData, rule: FilterRule, field: FilterField<TData>): boolean {
  const raw = readField(row, field)

  if (field.type === 'number') {
    if (raw == null || raw === '')
      return false
    const n = Number(raw)
    const target = Number(rule.value)
    if (Number.isNaN(n))
      return false
    if (rule.op === 'gt')
      return n > target
    return rule.op === 'lt' ? n < target : n === target
  }

  if (field.type === 'date') {
    const time = raw ? new Date(raw as string).getTime() : Number.NaN
    if (Number.isNaN(time))
      return false
    if (rule.op === 'lastDays')
      return time >= Date.now() - Number(rule.value) * DAY_MS
    const day = parseDay(rule.value as string)
    return rule.op === 'before' ? time < day : time >= day + DAY_MS
  }

  // Case-insensitive throughout: enum values arrive as `Pending` or `ACCEPTED`.
  if (VALUE_KIND[rule.op] === 'list') {
    const cells = enumValues(row, field)
    const hit = (rule.value as string[]).some(v => cells.includes(v.toLowerCase()))
    return rule.op === 'anyOf' ? hit : !hit
  }
  const text = String(raw ?? '').toLowerCase()
  const query = (rule.value as string).trim().toLowerCase()
  switch (rule.op) {
    case 'contains':
      return text.includes(query)
    case 'notContains':
      return !text.includes(query)
    case 'is':
      return text === query
    default:
      return text.trim() === ''
  }
}

/** Rows matching the complete rules, joined by the set's conjunction. */
export function applyRules<TData>(
  data: readonly TData[],
  ruleSet: FilterRuleSet,
  fields: readonly FilterField<TData>[],
): TData[] {
  const active = ruleSet.rules.flatMap((rule) => {
    const field = fields.find(f => f.id === rule.field)
    // A rule whose operator doesn't belong to its field's type (a stale link,
    // say) is skipped like an incomplete one.
    return field && OPERATORS[field.type].includes(rule.op) && isRuleComplete(rule) ? [{ rule, field }] : []
  })
  if (active.length === 0)
    return [...data]
  return data.filter(row =>
    ruleSet.conjunction === 'and'
      ? active.every(a => matchRule(row, a.rule, a.field))
      : active.some(a => matchRule(row, a.rule, a.field)),
  )
}

/**
 * How many rows have each option of an enum field, keyed by option value.
 * Under AND the count is within the rows the other rules leave; under OR the
 * other rules only add rows, so it is across everything.
 */
export function enumOptionCounts<TData>(
  data: readonly TData[],
  ruleSet: FilterRuleSet,
  ruleId: string,
  fields: readonly FilterField<TData>[],
  field: Extract<FilterField<TData>, { type: 'enum' }>,
): Map<string, number> {
  const base = ruleSet.conjunction === 'and'
    ? applyRules(data, { ...ruleSet, rules: ruleSet.rules.filter(r => r.id !== ruleId) }, fields)
    : data
  const byKey = new Map(field.options.map(o => [o.value.toLowerCase(), o.value]))
  const tally = new Map(field.options.map(o => [o.value, 0]))
  for (const row of base) {
    for (const key of new Set(enumValues(row, field))) {
      const value = byKey.get(key)
      if (value !== undefined)
        tally.set(value, (tally.get(value) ?? 0) + 1)
    }
  }
  return tally
}
