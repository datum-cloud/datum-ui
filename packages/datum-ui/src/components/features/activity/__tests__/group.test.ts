import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  bucketByDay,
  groupByDay,
  groupByDayAndResource,
  groupByResource,
  resourceDisplayName,
  resourceKey,
} from '../utils/group'
import { makeActivity } from './helpers'

afterEach(() => vi.useRealTimers())

describe('resourceKey / resourceDisplayName', () => {
  it('prefers the uid, else group/kind/namespace/name', () => {
    expect(resourceKey(makeActivity({ name: 'a', resourceUid: 'u1' }).spec.resource)).toBe('u1')
    expect(resourceKey(makeActivity({ name: 'a' }).spec.resource)).toBe(
      'apps/Deployment/default/web',
    )
  })

  it('uses the link that refers to the activity\'s own resource', () => {
    const a = makeActivity({
      name: 'a',
      resourceUid: 'r1',
      links: [
        {
          marker: 'alice',
          resource: { kind: 'User', name: 'alice', uid: 'user-1' },
          displayName: 'Alice',
        },
        {
          marker: 'Deployment web',
          resource: { kind: 'Deployment', name: 'web', uid: 'r1' },
          displayName: 'Web app',
        },
      ],
    })
    expect(resourceDisplayName(a)).toBe('Web app')
    expect(resourceDisplayName(makeActivity({ name: 'b' }))).toBe('web')
  })
})

describe('groupByResource', () => {
  it('groups by resource, newest group first, newest-first within', () => {
    const groups = groupByResource([
      makeActivity({ name: 'a1', resourceUid: 'a', timestamp: '2026-10-01T10:00:00Z' }),
      makeActivity({ name: 'b1', resourceUid: 'b', timestamp: '2026-10-01T12:00:00Z' }),
      makeActivity({ name: 'a2', resourceUid: 'a', timestamp: '2026-10-01T11:00:00Z' }),
    ])
    expect(groups.map(g => g.key)).toEqual(['b', 'a'])
    expect(groups[1]!.activities.map(a => a.metadata.name)).toEqual(['a2', 'a1'])
    expect(groups[1]!.latestTimestamp).toBe('2026-10-01T11:00:00Z')
  })
})

describe('bucketByDay', () => {
  it('labels Today / Yesterday and puts unknown dates last', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-30T15:00:00'))
    const sections = groupByDay([
      makeActivity({ name: 'x' }),
      makeActivity({ name: 't', timestamp: new Date('2026-10-30T09:00:00').toISOString() }),
      makeActivity({ name: 'y', timestamp: new Date('2026-10-29T09:00:00').toISOString() }),
      makeActivity({ name: 'o', timestamp: new Date('2026-10-26T09:00:00').toISOString() }),
    ])
    expect(sections.map(s => s.label)).toEqual([
      'Today',
      'Yesterday',
      '26 Oct',
      'Unknown date',
    ])
  })

  it('keeps input order within a day', () => {
    const out = bucketByDay(['b', 'a'], () => '2020-01-01T00:00:00Z')
    expect(out[0]!.items).toEqual(['b', 'a'])
  })
})

describe('groupByDayAndResource', () => {
  it('places each resource group on its latest day', () => {
    const sections = groupByDayAndResource([
      makeActivity({ name: 'a1', resourceUid: 'a', timestamp: '2020-01-02T10:00:00Z' }),
      makeActivity({ name: 'a2', resourceUid: 'a', timestamp: '2020-01-01T10:00:00Z' }),
      makeActivity({ name: 'b1', resourceUid: 'b', timestamp: '2020-01-01T09:00:00Z' }),
    ])
    expect(sections.map(s => s.items.map(g => g.key))).toEqual([['a'], ['b']])
  })
})
