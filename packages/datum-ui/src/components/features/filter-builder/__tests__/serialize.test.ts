import type { FilterFieldShape, FilterRule, FilterRuleSet } from '../types'
import { describe, expect, it } from 'vitest'
import { EMPTY_RULE_SET } from '../utils/rules'
import { parseRuleSet, serializeRuleSet } from '../utils/serialize'

const rule = (field: string, op: FilterRule['op'], value: FilterRule['value'], id = 'x'): FilterRule => ({ id, field, op, value })

/** Rules without their ids, which serialising doesn't keep. */
const bare = (set: FilterRuleSet) => ({ ...set, rules: set.rules.map(({ field, op, value }) => ({ field, op, value })) })

const everyKind: FilterRuleSet = {
  conjunction: 'or',
  rules: [
    rule('email', 'contains', 'datum'),
    rule('email', 'isEmpty', ''),
    rule('access', 'anyOf', ['Pending', 'Approved']),
    rule('access', 'noneOf', ['Rejected']),
    rule('score', 'gt', '0.5'),
    rule('created', 'lastDays', '7'),
    rule('created', 'before', '2024-03-11'),
  ],
}

describe('serializeRuleSet', () => {
  it('writes the conjunction, then one field:operator:value per rule', () => {
    expect(serializeRuleSet(everyKind)).toBe(
      'or;email:contains:datum;email:isEmpty;access:anyOf:Pending,Approved;access:noneOf:Rejected;score:gt:0.5;created:lastDays:7;created:before:2024-03-11',
    )
  })

  it('writes nothing when no rule is complete', () => {
    expect(serializeRuleSet(EMPTY_RULE_SET)).toBe('')
    expect(serializeRuleSet({ conjunction: 'or', rules: [rule('email', 'contains', ' '), rule('access', 'anyOf', [])] })).toBe('')
  })

  it('needs no further encoding in a URL', () => {
    const text = serializeRuleSet({
      conjunction: 'and',
      rules: [rule('spec.email', 'is', 'a b&c=d;e:f,g#h?i/j%k+l'), rule('tag', 'anyOf', ['x,y', 'ü ñ', 'p:q;r'])],
    })
    expect(text).toMatch(/^[\w\-.~!*'();:,%]+$/)
    const url = new URL(`https://example.test/list?filter=${text}#${text}`)
    expect(url.searchParams.get('filter')).toBe(decodeURIComponent(text))
    expect(url.hash).toBe(`#${text}`)
  })
})

describe('parseRuleSet', () => {
  it('round-trips every kind of rule', () => {
    expect(bare(parseRuleSet(serializeRuleSet(everyKind)))).toEqual(bare(everyKind))
  })

  it('round-trips values holding the separators, spaces and non-ASCII text', () => {
    const set: FilterRuleSet = {
      conjunction: 'and',
      rules: [
        rule('spec.email', 'is', 'a b&c=d;e:f,g#h?i/j%k+l'),
        rule('tag:with;odd,id', 'anyOf', ['x,y', 'ü ñ', 'p:q;r', '']),
        rule('name', 'notContains', '100%'),
      ],
    }
    expect(bare(parseRuleSet(serializeRuleSet(set)))).toEqual(bare(set))
  })

  it('round-trips through URLSearchParams', () => {
    const params = new URLSearchParams()
    params.set('filter', serializeRuleSet(everyKind))
    const read = new URLSearchParams(params.toString()).get('filter')
    expect(bare(parseRuleSet(read))).toEqual(bare(everyKind))
  })

  it('numbers the rules in order', () => {
    expect(parseRuleSet('and;a:is:x;b:is:y').rules.map(r => r.id)).toEqual(['r0', 'r1'])
  })

  it('reads nothing as an empty set, and a missing conjunction as AND', () => {
    expect(parseRuleSet('')).toEqual(EMPTY_RULE_SET)
    expect(parseRuleSet(null)).toEqual(EMPTY_RULE_SET)
    expect(parseRuleSet(undefined)).toEqual(EMPTY_RULE_SET)
    expect(bare(parseRuleSet('name:is:ada'))).toEqual({ conjunction: 'and', rules: [{ field: 'name', op: 'is', value: 'ada' }] })
    expect(parseRuleSet('or')).toEqual({ conjunction: 'or', rules: [] })
  })

  it('drops what it cannot read and keeps the rest', () => {
    const text = [
      'and',
      'name:is:ada',
      'name:frobnicate:x', // unknown operator
      ':is:x', // no field
      'name:is', // no value
      'name:is:a:b', // too many parts
      'name:is:%E0%A4%A', // malformed escape
      'score:gt:abc', // not a number
      'created:before:someday', // not a date
      'access:anyOf:Pending',
    ].join(';')
    expect(bare(parseRuleSet(text)).rules).toEqual([
      { field: 'name', op: 'is', value: 'ada' },
      { field: 'access', op: 'anyOf', value: ['Pending'] },
    ])
  })

  it('checks rules against the fields when given them', () => {
    const fields: FilterFieldShape[] = [
      { id: 'name', type: 'text' },
      { id: 'access', type: 'enum', operators: ['anyOf'] },
    ]
    const text = 'and;name:is:ada;name:gt:3;access:anyOf:Pending;access:noneOf:Rejected;other:is:x'
    expect(bare(parseRuleSet(text, fields)).rules).toEqual([
      { field: 'name', op: 'is', value: 'ada' },
      { field: 'access', op: 'anyOf', value: ['Pending'] },
    ])
  })

  it('de-duplicates list values', () => {
    expect(parseRuleSet('and;access:anyOf:a,b,a').rules[0]?.value).toEqual(['a', 'b'])
  })
})
