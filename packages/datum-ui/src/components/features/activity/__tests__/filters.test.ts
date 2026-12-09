import type { ActivityFilters } from '../types'
import { describe, expect, it } from 'vitest'
import { activityCelEnv, evaluateActivityCel } from '../fixtures/mock-cel'
import { celString } from '../utils/cel'
import {
  activityFilterCount,
  activityWatchFieldSelector,
  applyActivityFilterAction,
  buildActivityCel,
  matchActivity,
  mergeActivityFilters,
} from '../utils/filters'
import { verbCel } from '../utils/verb'
import { makeActivity } from './helpers'

describe('celString', () => {
  it('escapes quotes and backslashes', () => {
    expect(celString('it\'s a\\b')).toBe('\'it\\\'s a\\\\b\'')
  })

  it('escapes control characters', () => {
    expect(celString('a\nb\rc\td\u0001')).toBe('\'a\\nb\\rc\\td\\u0001\'')
  })
})

describe('buildActivityCel', () => {
  it('is undefined with nothing to filter', () => {
    expect(buildActivityCel({})).toBeUndefined()
    expect(buildActivityCel({ filters: { changeSource: 'all' } })).toBeUndefined()
    expect(buildActivityCel({ filters: { search: 'not cel' } })).toBeUndefined()
  })

  it('uses relatedUIDs for a uid by default, exact uid when asked', () => {
    expect(buildActivityCel({ resource: { uid: 'u1', kind: 'Ignored' } })).toBe('\'u1\' in spec.relatedUIDs')
    expect(buildActivityCel({ resource: { uid: 'u1', includeRelated: false } })).toBe('spec.resource.uid == \'u1\'')
  })

  it('builds resource, facet and extra clauses', () => {
    const cel = buildActivityCel({
      resource: { apiGroup: 'compute.datumapis.com', name: 'web', match: 'prefix' },
      filters: {
        changeSource: 'human',
        kinds: ['Workload', 'Instance'],
        actors: ['a@x.io'],
        verbs: ['delete'],
      },
      extra: 'spec.resource.namespace == \'default\'',
    })
    expect(cel).toBe(
      [
        'spec.resource.apiGroup == \'compute.datumapis.com\'',
        'spec.resource.name.startsWith(\'web\')',
        'spec.changeSource == \'human\'',
        `(${verbCel('delete').join(' || ')})`,
        '(spec.resource.kind == \'Workload\' || spec.resource.kind == \'Instance\')',
        'spec.actor.name == \'a@x.io\'',
        '(spec.resource.namespace == \'default\')',
      ].join(' && '),
    )
  })

  it('keeps an empty apiGroup (core) as a filter', () => {
    expect(buildActivityCel({ resource: { apiGroup: '', kind: 'Secret' } }))
      .toBe('spec.resource.apiGroup == \'\' && spec.resource.kind == \'Secret\'')
  })
})

describe('activityWatchFieldSelector', () => {
  it('only sends changeSource (apiGroup/kind subjects are broken server-side)', () => {
    expect(activityWatchFieldSelector({ filters: { changeSource: 'system', kinds: ['HTTPProxy'] } })).toBe('spec.changeSource=system')
    expect(activityWatchFieldSelector({ filters: { kinds: ['A'] } })).toBeUndefined()
    expect(activityWatchFieldSelector({ filters: { changeSource: 'all' } })).toBeUndefined()
  })
})

describe('matchActivity', () => {
  const a = makeActivity({
    name: 'a',
    summary: 'alice deleted Workload web-old',
    kind: 'Workload',
    apiGroup: 'compute.datumapis.com',
    resourceName: 'web-old',
    resourceUid: 'wl-1',
    related: [{ kind: 'Project', name: 'p', uid: 'proj-1' }],
  })

  it('matches structured filters client-side', () => {
    expect(matchActivity(a, { resource: { name: 'web', match: 'prefix' } })).toBe('match')
    expect(matchActivity(a, { resource: { name: 'web' } })).toBe('no-match')
    expect(matchActivity(a, { resource: { uid: 'proj-1' } })).toBe('match')
    expect(matchActivity(a, { resource: { uid: 'proj-1', includeRelated: false } })).toBe('no-match')
    expect(matchActivity(a, { filters: { verbs: ['delete'] } })).toBe('match')
    expect(matchActivity(a, { filters: { verbs: ['create'] } })).toBe('no-match')
    expect(matchActivity(a, { filters: { changeSource: 'system' } })).toBe('no-match')
  })

  it('defers to the server when raw CEL or search applies', () => {
    expect(matchActivity(a, { extra: 'spec.origin.type == \'audit\'' })).toBe('unknown')
    expect(matchActivity(a, { filters: { search: 'web' } })).toBe('unknown')
    expect(matchActivity(a, { filters: { kinds: ['Domain'], search: 'web' } })).toBe('no-match')
  })

  it('agrees with the server CEL for resource filters (parity)', () => {
    const cases = [
      { name: 'web', match: 'prefix' as const },
      { name: 'web' },
      { name: 'web-old' },
      { uid: 'proj-1' },
      { uid: 'proj-1', includeRelated: false },
      { uid: 'wl-1', includeRelated: false },
      { apiGroup: 'compute.datumapis.com', kind: 'Workload' },
      { apiGroup: '', kind: 'Workload' },
    ]
    for (const resource of cases) {
      const server = evaluateActivityCel(buildActivityCel({ resource })!, activityCelEnv(a))
      expect([resource, matchActivity(a, { resource }) === 'match']).toEqual([resource, server])
    }
  })
})

describe('mergeActivityFilters', () => {
  it('lets locked values win', () => {
    expect(mergeActivityFilters({ changeSource: 'human', kinds: ['A'] }, { changeSource: 'system' }))
      .toEqual({ changeSource: 'system', kinds: ['A'] })
  })

  it('merges exclusions per field instead of replacing the user\'s', () => {
    const merged = mergeActivityFilters(
      { exclude: { actors: ['bob'], kinds: ['Domain'] } },
      { exclude: { kinds: ['Secret'] } },
    )
    expect(merged.exclude).toEqual({ actors: ['bob'], kinds: ['Secret', 'Domain'] })
    const cel = buildActivityCel({ filters: merged })!
    expect(cel).toContain('bob')
    expect(cel).toContain('Secret')
  })

  it('keeps locked exclusions when the user has none', () => {
    expect(mergeActivityFilters({}, { exclude: { kinds: ['Secret'] } }).exclude).toEqual({ kinds: ['Secret'] })
  })
})

describe('exclusions', () => {
  const act = makeActivity({
    name: 'x',
    summary: 'alice deleted Secret tls',
    kind: 'Secret',
    resourceName: 'tls',
    actor: 'alice@acme.dev',
  })

  it('generates negated CEL', () => {
    expect(buildActivityCel({ filters: { exclude: { actors: ['alice@acme.dev', 'bob@acme.dev'] } } }))
      .toBe('!((spec.actor.name == \'alice@acme.dev\' || spec.actor.name == \'bob@acme.dev\'))')
    expect(buildActivityCel({ filters: { names: ['tls'], exclude: { kinds: ['Secret'] } } }))
      .toBe('spec.resource.name == \'tls\' && !(spec.resource.kind == \'Secret\')')
  })

  it('matches client-side with the same semantics as the CEL (parity)', () => {
    const cases: ActivityFilters[] = [
      { exclude: { actors: ['alice@acme.dev'] } },
      { exclude: { actors: ['bob@acme.dev'] } },
      { exclude: { kinds: ['Secret'] } },
      { exclude: { names: ['other'] } },
      { exclude: { verbs: ['delete'] } },
      { exclude: { verbs: ['create'] } },
      { names: ['tls'] },
      { names: ['nope'] },
      { kinds: ['Secret'], exclude: { actors: ['bob@acme.dev'] } },
    ]
    for (const filters of cases) {
      const cel = buildActivityCel({ filters })!
      const server = evaluateActivityCel(cel, activityCelEnv(act))
      expect([filters, matchActivity(act, { filters }) === 'match']).toEqual([filters, server])
    }
  })

  it('applies "Only this" and "Exclude" row actions', () => {
    let f: ActivityFilters = { actors: ['a', 'b'] }
    f = applyActivityFilterAction(f, 'exclude', 'actors', 'a')
    expect(f).toEqual({ actors: ['b'], exclude: { actors: ['a'] } })
    f = applyActivityFilterAction(f, 'only', 'actors', 'a')
    expect(f).toEqual({ actors: ['a'], exclude: undefined })
    expect(activityFilterCount(applyActivityFilterAction({}, 'exclude', 'kinds', 'Secret'))).toBe(1)
  })

  it('counts each active field once', () => {
    expect(activityFilterCount({})).toBe(0)
    expect(activityFilterCount({ search: '  ', changeSource: 'human' })).toBe(0)
    expect(activityFilterCount({ search: 'x', kinds: ['A', 'B'], exclude: { actors: ['c'], verbs: ['delete'] } })).toBe(4)
  })
})
