import type { FilterRule } from '../../filter-builder'
import type { ActivityFacetField, ActivityFilters } from '../types'
import { describe, expect, it } from 'vitest'
import {
  activityFiltersToRules,
  activityRuleSelection,
  activitySelectionKey,
  applyActivityRules,
  syncActivityRules,
} from '../utils/filter-rules'
import { buildActivityCel } from '../utils/filters'

const FIELDS: readonly ActivityFacetField[] = ['verbs', 'kinds', 'actors', 'interfaces']

const rule = (id: string, field: string, op: FilterRule['op'], value: FilterRule['value']): FilterRule => ({ id, field, op, value })

describe('activityFiltersToRules', () => {
  it('makes an "is any of" rule per include list and an "is none of" rule per exclude list, in field order', () => {
    const filters: ActivityFilters = {
      changeSource: 'human',
      search: 'tls',
      actors: ['alice@acme.dev'],
      kinds: ['Secret', 'Domain'],
      exclude: { kinds: ['Workload'], interfaces: ['controller'] },
    }
    expect(activityFiltersToRules(filters, FIELDS)).toEqual([
      rule('kinds.anyOf', 'kinds', 'anyOf', ['Secret', 'Domain']),
      rule('kinds.noneOf', 'kinds', 'noneOf', ['Workload']),
      rule('actors.anyOf', 'actors', 'anyOf', ['alice@acme.dev']),
      rule('interfaces.noneOf', 'interfaces', 'noneOf', ['controller']),
    ])
  })

  it('has no rules for nothing, empty lists, or fields that are not offered', () => {
    expect(activityFiltersToRules({}, FIELDS)).toEqual([])
    expect(activityFiltersToRules({ changeSource: 'human', search: 'x', kinds: [], exclude: { actors: [] } }, FIELDS)).toEqual([])
    // Names are set from a row's menu; a locked or hidden field is not offered either.
    expect(activityFiltersToRules({ names: ['api'], kinds: ['Secret'] }, ['actors'])).toEqual([])
  })
})

describe('applyActivityRules', () => {
  it('writes each rule to its list and keeps everything the rules do not cover', () => {
    const filters: ActivityFilters = { changeSource: 'human', search: 'tls', names: ['api'], exclude: { names: ['old'] } }
    const next = applyActivityRules(filters, [
      rule('a', 'actors', 'anyOf', ['alice@acme.dev']),
      rule('b', 'kinds', 'noneOf', ['Secret']),
      rule('c', 'verbs', 'anyOf', ['create', 'delete']),
    ], FIELDS)
    expect(next).toEqual({
      changeSource: 'human',
      search: 'tls',
      names: ['api'],
      actors: ['alice@acme.dev'],
      verbs: ['create', 'delete'],
      exclude: { names: ['old'], kinds: ['Secret'] },
    })
  })

  it('clears a list whose rule is gone, and drops an empty exclude', () => {
    const filters: ActivityFilters = { kinds: ['Secret'], actors: ['a'], exclude: { kinds: ['Domain'] } }
    const next = applyActivityRules(filters, [rule('a', 'actors', 'anyOf', ['a'])], FIELDS)
    expect(next.kinds).toBeUndefined()
    expect(next.exclude).toBeUndefined()
    expect(next.actors).toEqual(['a'])
  })

  it('merges rules on the same field and operator, without repeats', () => {
    const next = applyActivityRules({}, [
      rule('a', 'actors', 'anyOf', ['alice', 'ben']),
      rule('b', 'kinds', 'anyOf', ['Secret']),
      rule('c', 'actors', 'anyOf', ['ben', 'cara']),
      rule('d', 'actors', 'noneOf', ['dan']),
      rule('e', 'actors', 'noneOf', ['dan', 'eve']),
    ], FIELDS)
    expect(next.actors).toEqual(['alice', 'ben', 'cara'])
    expect(next.kinds).toEqual(['Secret'])
    expect(next.exclude).toEqual({ actors: ['dan', 'eve'] })
  })

  it('ignores rules it cannot express', () => {
    const next = applyActivityRules({ kinds: ['Secret'] }, [
      rule('a', 'actors', 'anyOf', []), // no values yet
      rule('b', 'actors', 'contains', 'ali'), // not an enum operator
      rule('c', 'names', 'anyOf', ['api']), // not an offered field
      rule('d', 'toString', 'anyOf', ['x']), // not a field at all
      rule('e', 'verbs', 'anyOf', ['create', 'explode', 'constructor']), // unknown verbs
      rule('f', 'kinds', 'anyOf', ['', 'Domain']),
    ], FIELDS)
    expect(next).toEqual({ verbs: ['create'], kinds: ['Domain'] })
  })

  it('leaves fields that are not offered exactly as they were', () => {
    const filters: ActivityFilters = { kinds: ['Secret'], actors: ['a'], exclude: { kinds: ['Domain'] } }
    const next = applyActivityRules(filters, [], ['actors'])
    expect(next).toEqual({ kinds: ['Secret'], exclude: { kinds: ['Domain'] } })
  })

  it('round-trips with activityFiltersToRules', () => {
    const filters: ActivityFilters = {
      changeSource: 'all',
      search: 'proxy',
      verbs: ['update'],
      kinds: ['HTTPProxy', 'Domain'],
      interfaces: ['cli'],
      exclude: { actors: ['bot@acme.dev'], kinds: ['Secret'] },
    }
    const rules = activityFiltersToRules(filters, FIELDS)
    expect(applyActivityRules(filters, rules, FIELDS)).toEqual(filters)
    // From nothing but the rules, the same lists come back.
    expect(applyActivityRules({}, rules, FIELDS)).toEqual({
      verbs: ['update'],
      kinds: ['HTTPProxy', 'Domain'],
      interfaces: ['cli'],
      exclude: { actors: ['bot@acme.dev'], kinds: ['Secret'] },
    })
    // And the rules made from that are the rules we started with.
    expect(activityFiltersToRules(applyActivityRules({}, rules, FIELDS), FIELDS)).toEqual(rules)
  })

  it('produces the CEL the same lists always did', () => {
    const viaRules = applyActivityRules({ changeSource: 'human' }, [
      rule('a', 'kinds', 'anyOf', ['Secret', 'Domain']),
      rule('b', 'actors', 'noneOf', ['bot@acme.dev']),
    ], FIELDS)
    const direct: ActivityFilters = { changeSource: 'human', kinds: ['Secret', 'Domain'], exclude: { actors: ['bot@acme.dev'] } }
    expect(buildActivityCel({ filters: viaRules })).toBe(buildActivityCel({ filters: direct }))
  })
})

describe('activityRuleSelection', () => {
  it('lists include and exclude per offered field', () => {
    expect(activityRuleSelection([rule('a', 'kinds', 'anyOf', ['Secret']), rule('b', 'kinds', 'noneOf', ['Domain'])], ['kinds', 'actors'])).toEqual({
      kinds: { include: ['Secret'], exclude: ['Domain'] },
      actors: { include: [], exclude: [] },
    })
  })
})

describe('activitySelectionKey', () => {
  it('is equal for equal selections and blind to everything else', () => {
    const a: ActivityFilters = { kinds: ['Secret'], search: 'x', changeSource: 'human', names: ['api'] }
    const b: ActivityFilters = { kinds: ['Secret'], exclude: {} }
    expect(activitySelectionKey(a, FIELDS)).toBe(activitySelectionKey(b, FIELDS))
    expect(activitySelectionKey(a, FIELDS)).not.toBe(activitySelectionKey({ kinds: ['Domain'] }, FIELDS))
    expect(activitySelectionKey(a, FIELDS)).not.toBe(activitySelectionKey({ exclude: { kinds: ['Secret'] } }, FIELDS))
  })
})

describe('syncActivityRules', () => {
  it('updates rows in place, keeps unfinished rows, and appends lists no row shows', () => {
    const rows = [
      rule('r0', 'actors', 'anyOf', ['alice', 'ben']),
      rule('r1', 'kinds', 'anyOf', []), // being filled in
      rule('r2', 'interfaces', 'noneOf', ['cli']),
    ]
    // Ben's chip was removed, the interface exclusion cleared, and a row's
    // "Exclude" added a resource type.
    const filters: ActivityFilters = { actors: ['alice'], exclude: { kinds: ['Secret'] } }
    expect(syncActivityRules(rows, filters, FIELDS)).toEqual([
      rule('r0', 'actors', 'anyOf', ['alice']),
      rule('r1', 'kinds', 'anyOf', []),
      rule('r2', 'interfaces', 'noneOf', []),
      rule('kinds.noneOf', 'kinds', 'noneOf', ['Secret']),
    ])
  })

  it('gives a list to the first row on it and empties a repeat', () => {
    const rows = [rule('r0', 'actors', 'anyOf', ['alice']), rule('r1', 'actors', 'anyOf', ['ben'])]
    expect(syncActivityRules(rows, { actors: ['alice', 'ben', 'cara'] }, FIELDS)).toEqual([
      rule('r0', 'actors', 'anyOf', ['alice', 'ben', 'cara']),
      rule('r1', 'actors', 'anyOf', []),
    ])
  })

  it('drops rows on fields no longer offered and never repeats an id', () => {
    // A row made for kinds, then switched to actors, keeps its id.
    const rows = [rule('kinds.anyOf', 'actors', 'anyOf', ['alice']), rule('r1', 'interfaces', 'anyOf', ['cli'])]
    const synced = syncActivityRules(rows, { actors: ['alice'], kinds: ['Secret'], interfaces: ['cli'] }, ['kinds', 'actors'])
    expect(synced.map(r => [r.field, r.value])).toEqual([['actors', ['alice']], ['kinds', ['Secret']]])
    expect(new Set(synced.map(r => r.id)).size).toBe(2)
  })
})
