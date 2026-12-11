import type { FilterField, FilterRule, FilterRuleSet } from '../types'
import { describe, expect, it } from 'vitest'
import {
  applyRules,
  blankRule,
  enumOptionCounts,
  fieldOperators,
  isRuleComplete,
  nextRuleId,
  reconcileRules,
  rulesSignature,
  seedRules,
} from '../utils/rules'

interface Row {
  name: string
  score?: number
  projects?: string[]
  email?: string
  status: { access: string }
  createdAt: string
}

const DAY_MS = 86_400_000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString()

const rows: Row[] = [
  {
    name: 'Ada',
    score: 0.2,
    projects: ['p1', 'p2'],
    email: 'ada@datum.net',
    status: { access: 'Pending' },
    createdAt: daysAgo(2),
  },
  {
    name: 'Bo',
    score: 0.8,
    projects: ['p3'],
    email: 'bo@gmail.com',
    status: { access: 'Approved' },
    createdAt: daysAgo(40),
  },
  { name: 'Cy', email: '', status: { access: 'Rejected' }, createdAt: '2024-03-10T12:00:00' },
]

const fields: FilterField<Row>[] = [
  { id: 'name', label: 'Name', type: 'text', accessor: row => row.name },
  { id: 'email', label: 'Email', type: 'text', accessor: 'email' },
  { id: 'access', label: 'Access', type: 'enum', accessor: 'status.access', options: [] },
  { id: 'created', label: 'Created', type: 'date', accessor: 'createdAt' },
  { id: 'score', label: 'Score', type: 'number', accessor: 'score' },
  { id: 'projects', label: 'Projects', type: 'enum', accessor: 'projects', options: [] },
]

function names(rules: Omit<FilterRule, 'id'>[], conjunction: FilterRuleSet['conjunction'] = 'and') {
  return applyRules(rows, { conjunction, rules: rules.map((r, i) => ({ ...r, id: String(i) })) }, fields).map(r => r.name)
}

describe('applyRules', () => {
  it('text operators are case-insensitive', () => {
    expect(names([{ field: 'email', op: 'contains', value: 'DATUM' }])).toEqual(['Ada'])
    expect(names([{ field: 'email', op: 'notContains', value: 'datum' }])).toEqual(['Bo', 'Cy'])
    expect(names([{ field: 'name', op: 'is', value: 'bo' }])).toEqual(['Bo'])
    expect(names([{ field: 'email', op: 'isEmpty', value: '' }])).toEqual(['Cy'])
  })

  it('enum operators match any / none of the values', () => {
    expect(names([{ field: 'access', op: 'anyOf', value: ['pending', 'Approved'] }])).toEqual(['Ada', 'Bo'])
    expect(names([{ field: 'access', op: 'noneOf', value: ['Pending'] }])).toEqual(['Bo', 'Cy'])
  })

  it('enum operators match any entry of an array value', () => {
    expect(names([{ field: 'projects', op: 'anyOf', value: ['P2'] }])).toEqual(['Ada'])
    expect(names([{ field: 'projects', op: 'noneOf', value: ['p3'] }])).toEqual(['Ada', 'Cy'])
  })

  it('number operators skip rows without a value', () => {
    expect(names([{ field: 'score', op: 'gt', value: '0.5' }])).toEqual(['Bo'])
    expect(names([{ field: 'score', op: 'lt', value: '0.5' }])).toEqual(['Ada'])
    expect(names([{ field: 'score', op: 'eq', value: '0.8' }])).toEqual(['Bo'])
  })

  it('date operators use day counts and local calendar days', () => {
    expect(names([{ field: 'created', op: 'lastDays', value: '7' }])).toEqual(['Ada'])
    expect(names([{ field: 'created', op: 'before', value: '2024-03-11' }])).toEqual(['Cy'])
    // "after" a day excludes that day itself.
    expect(names([{ field: 'created', op: 'after', value: '2024-03-10' }])).toEqual(['Ada', 'Bo'])
  })

  it('joins rules with and / or', () => {
    const rules: Omit<FilterRule, 'id'>[] = [
      { field: 'access', op: 'anyOf', value: ['Pending'] },
      { field: 'name', op: 'is', value: 'Bo' },
    ]
    expect(names(rules, 'and')).toEqual([])
    expect(names(rules, 'or')).toEqual(['Ada', 'Bo'])
  })

  it('ignores incomplete rules instead of matching nothing', () => {
    expect(
      names([
        { field: 'name', op: 'contains', value: '  ' },
        { field: 'access', op: 'anyOf', value: [] },
        { field: 'created', op: 'lastDays', value: '' },
      ]),
    ).toEqual(['Ada', 'Bo', 'Cy'])
  })

  it('ignores rules on unknown fields or with another type\'s operator', () => {
    expect(names([{ field: 'nope', op: 'is', value: 'x' }])).toEqual(['Ada', 'Bo', 'Cy'])
    expect(names([{ field: 'score', op: 'contains', value: '0.8' }])).toEqual(['Ada', 'Bo', 'Cy'])
  })

  it('reads the field id as a dot-path when there is no accessor', () => {
    const byId: FilterField<Row>[] = [{ id: 'status.access', label: 'Access', type: 'enum', options: [] }]
    const set: FilterRuleSet = { conjunction: 'and', rules: [{ id: 'a', field: 'status.access', op: 'anyOf', value: ['Rejected'] }] }
    expect(applyRules(rows, set, byId).map(r => r.name)).toEqual(['Cy'])
  })
})

describe('rule helpers', () => {
  it('makes ids from the rules alone, never reusing one', () => {
    expect(nextRuleId([])).toBe('r0')
    const rules: FilterRule[] = [
      { id: 'r1', field: 'name', op: 'is', value: 'a' },
      { id: 'r2', field: 'name', op: 'is', value: 'b' },
    ]
    expect(nextRuleId(rules)).toBe('r3')
    expect(nextRuleId([rules[1]!])).toBe('r1')
    // Same input, same id: nothing is counted across calls.
    expect(blankRule(fields[0]!, rules).id).toBe(blankRule(fields[0]!, rules).id)
  })

  it('starts a blank rule on the field\'s first operator', () => {
    expect(blankRule(fields[0]!)).toEqual({ id: 'r0', field: 'name', op: 'contains', value: '' })
    expect(blankRule(fields[2]!)).toEqual({ id: 'r0', field: 'access', op: 'anyOf', value: [] })
    expect(blankRule({ id: 'access', type: 'enum', operators: ['noneOf'] }).op).toBe('noneOf')
  })

  it('limits a field to its own operators, ignoring ones its type lacks', () => {
    expect(fieldOperators({ id: 'a', type: 'text' })).toEqual(['contains', 'notContains', 'is', 'isEmpty'])
    expect(fieldOperators({ id: 'a', type: 'text', operators: ['is', 'contains'] })).toEqual(['is', 'contains'])
    expect(fieldOperators({ id: 'a', type: 'enum', operators: ['gt'] })).toEqual(['anyOf', 'noneOf'])
  })

  it('knows when a rule has a usable value', () => {
    const rule = (op: FilterRule['op'], value: FilterRule['value']): FilterRule => ({ id: 'a', field: 'f', op, value })
    expect(isRuleComplete(rule('isEmpty', ''))).toBe(true)
    expect(isRuleComplete(rule('contains', ' '))).toBe(false)
    expect(isRuleComplete(rule('anyOf', []))).toBe(false)
    expect(isRuleComplete(rule('anyOf', ['a']))).toBe(true)
    expect(isRuleComplete(rule('eq', 'abc'))).toBe(false)
    expect(isRuleComplete(rule('eq', '0'))).toBe(true)
    expect(isRuleComplete(rule('lastDays', '0'))).toBe(false)
    expect(isRuleComplete(rule('before', '2024-13'))).toBe(false)
    expect(isRuleComplete(rule('after', '2024-03-10'))).toBe(true)
    // A value of the wrong shape is incomplete, not a crash.
    expect(isRuleComplete(rule('anyOf', 'a'))).toBe(false)
    expect(isRuleComplete(rule('contains', ['a']))).toBe(false)
  })
})

describe('enumOptionCounts', () => {
  const access: Extract<FilterField<Row>, { type: 'enum' }> = {
    id: 'access',
    label: 'Access',
    type: 'enum',
    accessor: 'status.access',
    options: [
      { value: 'Pending', label: 'Pending' },
      { value: 'Approved', label: 'Approved' },
      { value: 'Suspended', label: 'Suspended' },
    ],
  }
  const all = [...fields.filter(f => f.id !== 'access'), access]
  const rules: FilterRule[] = [
    { id: 'a', field: 'access', op: 'anyOf', value: ['Pending'] },
    { id: 'b', field: 'email', op: 'contains', value: 'gmail' },
  ]

  it('counts within what the other rules leave under AND', () => {
    const counts = enumOptionCounts(rows, { conjunction: 'and', rules }, 'a', all, access)
    expect(Object.fromEntries(counts)).toEqual({ Pending: 0, Approved: 1, Suspended: 0 })
  })

  it('counts across every row under OR', () => {
    const counts = enumOptionCounts(rows, { conjunction: 'or', rules }, 'a', all, access)
    expect(Object.fromEntries(counts)).toEqual({ Pending: 1, Approved: 1, Suspended: 0 })
  })
})

describe('editor rows', () => {
  const rule = (id: string, field: string, op: FilterRule['op'], value: FilterRule['value']): FilterRule => ({ id, field, op, value })

  it('seeds one blank row when there are no rules, and otherwise the rules', () => {
    expect(seedRules([], fields[0])).toEqual([{ id: 'r0', field: 'name', op: 'contains', value: '' }])
    const rules = [rule('a', 'name', 'is', 'ada')]
    expect(seedRules(rules, fields[0])).toEqual(rules)
    expect(seedRules([], undefined)).toEqual([])
  })

  it('signs the finished rules, in order, whatever their ids', () => {
    const a = [rule('a', 'name', 'is', 'ada'), rule('b', 'name', 'contains', ''), rule('c', 'access', 'anyOf', ['x'])]
    const b = [rule('r0', 'name', 'is', 'ada'), rule('r1', 'access', 'anyOf', ['x'])]
    expect(rulesSignature(a)).toBe(rulesSignature(b))
    expect(rulesSignature(a)).not.toBe(rulesSignature([...b].reverse()))
    expect(rulesSignature([])).toBe(rulesSignature([rule('a', 'access', 'anyOf', [])]))
  })

  it('reconciles finished rows and never touches unfinished ones', () => {
    const rows = [
      rule('a', 'name', 'is', 'ada'),
      rule('blank', 'name', 'contains', ''),
      rule('b', 'score', 'gt', '1'),
      rule('picking', 'access', 'anyOf', []),
      rule('gone', 'email', 'isEmpty', ''),
    ]
    const incoming = [rule('b', 'score', 'gt', '5'), rule('new', 'name', 'is', 'cy'), rule('a', 'name', 'is', 'ada')]
    expect(reconcileRules(rows, incoming)).toEqual([
      rule('a', 'name', 'is', 'ada'),
      rule('blank', 'name', 'contains', ''),
      rule('b', 'score', 'gt', '5'),
      rule('picking', 'access', 'anyOf', []),
      rule('new', 'name', 'is', 'cy'),
    ])
  })

  it('matches renumbered rules by what they say, keeping the row ids', () => {
    // A value read back from a URL: same rules, ids by position.
    const rows = [rule('r3', 'name', 'is', 'ada'), rule('r5', 'score', 'gt', '1'), rule('r6', 'name', 'contains', '')]
    const incoming = [rule('r0', 'score', 'gt', '1'), rule('r1', 'name', 'is', 'ada')]
    expect(reconcileRules(rows, incoming)).toEqual(rows)
  })

  it('never repeats an id, and ignores incoming rules with no value', () => {
    const rows = [rule('r0', 'name', 'contains', '')]
    const incoming = [rule('r0', 'name', 'is', 'ada'), rule('r1', 'access', 'anyOf', [])]
    const out = reconcileRules(rows, incoming)
    expect(out.map(r => [r.field, r.op, r.value])).toEqual([['name', 'contains', ''], ['name', 'is', 'ada']])
    expect(new Set(out.map(r => r.id)).size).toBe(2)
  })
})
