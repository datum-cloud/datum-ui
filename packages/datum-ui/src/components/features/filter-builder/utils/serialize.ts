/**
 * Rule set ⇄ one compact string, for a query parameter or a saved view.
 *
 *   and;email:contains:datum;access:anyOf:Pending,Approved;created:lastDays:7
 *
 * The conjunction first, then one `field:operator:value` per rule, joined by
 * `;`. List values are joined by `,`. Field ids and values are
 * percent-encoded, so the separators never appear inside them and the result
 * needs no further encoding in a URL query or fragment.
 *
 * Only complete rules are written. Rule ids are not: parsing numbers them
 * `r0`, `r1`, … in order.
 */
import type { FilterConjunction, FilterFieldShape, FilterRule, FilterRuleSet } from '../types'
import { EMPTY_RULE_SET, fieldOperators, isFilterOperator, isRuleComplete, VALUE_KIND } from './rules'

const RULE_SEPARATOR = ';'
const PART_SEPARATOR = ':'
const VALUE_SEPARATOR = ','

/** Bounds for parsing, so a hand-made link can't build an enormous rule set. */
const MAX_RULES = 50
const MAX_VALUES = 200
const MAX_VALUE_LENGTH = 512

function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text)
  }
  catch {
    return undefined
  }
}

/** The complete rules of a set as one URL-safe string; `''` when nothing filters. */
export function serializeRuleSet(ruleSet: FilterRuleSet): string {
  const rules = ruleSet.rules.filter(isRuleComplete).map((rule) => {
    const head = `${encodeURIComponent(rule.field)}${PART_SEPARATOR}${rule.op}`
    if (VALUE_KIND[rule.op] === 'none')
      return head
    const value = Array.isArray(rule.value)
      ? rule.value.map(encodeURIComponent).join(VALUE_SEPARATOR)
      : encodeURIComponent(rule.value)
    return `${head}${PART_SEPARATOR}${value}`
  })
  return rules.length ? [ruleSet.conjunction, ...rules].join(RULE_SEPARATOR) : ''
}

function parseRule(text: string, fields: readonly FilterFieldShape[] | undefined): Omit<FilterRule, 'id'> | undefined {
  const [rawField = '', op = '', ...rest] = text.split(PART_SEPARATOR)
  const field = decode(rawField)
  if (!field || !isFilterOperator(op))
    return undefined
  if (fields) {
    const known = fields.find(f => f.id === field)
    if (!known || !fieldOperators(known).includes(op))
      return undefined
  }
  const kind = VALUE_KIND[op]
  if (kind === 'none')
    return { field, op, value: '' }
  // A value never holds a raw `:`, so more parts than three is not ours.
  if (rest.length !== 1)
    return undefined
  if (kind === 'list') {
    const values = rest[0]!.split(VALUE_SEPARATOR).slice(0, MAX_VALUES).map(decode)
    if (values.some(v => v === undefined || v.length > MAX_VALUE_LENGTH))
      return undefined
    return { field, op, value: [...new Set(values as string[])] }
  }
  const value = decode(rest[0]!)
  if (value === undefined || value.length > MAX_VALUE_LENGTH)
    return undefined
  return { field, op, value }
}

/**
 * Read a string written by `serializeRuleSet`. Anything that doesn't parse is
 * dropped, so an old or hand-edited link still opens. Pass `fields` to also
 * drop rules on unknown fields or with operators a field doesn't offer.
 */
export function parseRuleSet(
  text: string | null | undefined,
  fields?: readonly FilterFieldShape[],
): FilterRuleSet {
  if (!text)
    return EMPTY_RULE_SET
  const parts = text.split(RULE_SEPARATOR)
  let conjunction: FilterConjunction = 'and'
  if (parts[0] === 'and' || parts[0] === 'or')
    conjunction = parts.shift() as FilterConjunction
  const rules: FilterRule[] = []
  for (const part of parts) {
    if (rules.length >= MAX_RULES)
      break
    const rule = parseRule(part, fields)
    if (rule && isRuleComplete({ ...rule, id: '' }))
      rules.push({ ...rule, id: `r${rules.length}` })
  }
  return { conjunction, rules }
}
