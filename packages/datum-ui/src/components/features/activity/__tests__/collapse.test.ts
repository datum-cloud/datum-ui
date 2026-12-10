import { describe, expect, it } from 'vitest'
import { collapseRuns, limitByRows } from '../utils/collapse'
import { makeActivity } from './helpers'

function at(name: string, iso: string, opts: Partial<Parameters<typeof makeActivity>[0]> = {}) {
  return makeActivity({
    name,
    timestamp: iso,
    changeSource: 'system',
    actor: 'gateway',
    resourceUid: 'r1',
    ...opts,
  })
}

describe('collapseRuns', () => {
  it('folds automation by any controller together unless system details are on', () => {
    const byController = (name: string, iso: string, controller: string) => {
      const a = at(name, iso, { actor: controller })
      a.spec.actor.type = 'controller'
      return a
    }
    const items = [
      byController('a', '2026-10-30T12:10:00Z', 'networking.datumapis.com/gateway-controller'),
      byController('b', '2026-10-30T12:05:00Z', 'compute.datumapis.com/instance-controller'),
    ]
    expect(collapseRuns(items, 'system')).toHaveLength(1)
    expect(collapseRuns(items, 'system', undefined, { systemDetails: true })).toHaveLength(2)
    expect(limitByRows(items, 'system', 1)).toHaveLength(2)
  })

  it('folds consecutive system events by the same actor on the same resource', () => {
    const rows = collapseRuns(
      [
        at('a', '2026-10-30T12:10:00Z'),
        at('b', '2026-10-30T12:05:00Z'),
        at('c', '2026-10-30T12:00:00Z'),
        at('d', '2026-10-30T11:59:00Z', { resourceUid: 'r2' }),
      ],
      'system',
    )
    expect(rows.map(r => [r.head.metadata.name, r.rest.map(x => x.metadata.name)])).toEqual([
      ['a', ['b', 'c']],
      ['d', []],
    ])
  })

  it('breaks runs on human changes (system mode), gaps over the window, and day boundaries', () => {
    expect(
      collapseRuns(
        [
          at('a', '2026-10-30T12:10:00Z'),
          at('b', '2026-10-30T12:05:00Z', { changeSource: 'human' }),
        ],
        'system',
      ).length,
    ).toBe(2)
    expect(
      collapseRuns([at('a', '2026-10-30T12:30:00Z'), at('b', '2026-10-30T12:00:00Z')], 'system')
        .length,
    ).toBe(2)
    const late = new Date(2026, 9, 30, 0, 5).toISOString()
    const early = new Date(2026, 9, 29, 23, 58).toISOString()
    expect(collapseRuns([at('a', late), at('b', early)], 'system').length).toBe(2)
  })

  it('folds human runs only in "all" mode; "none" never folds', () => {
    const human = [
      at('a', '2026-10-30T12:10:00Z', { changeSource: 'human' }),
      at('b', '2026-10-30T12:09:00Z', { changeSource: 'human' }),
    ]
    expect(collapseRuns(human, 'system').length).toBe(2)
    expect(collapseRuns(human, 'all').length).toBe(1)
    expect(
      collapseRuns([at('a', '2026-10-30T12:10:00Z'), at('b', '2026-10-30T12:09:00Z')], 'none')
        .length,
    ).toBe(2)
  })

  it('lets a newly streamed item join the run as its head', () => {
    const rows = collapseRuns(
      [
        at('new', '2026-10-30T12:12:00Z'),
        at('a', '2026-10-30T12:10:00Z'),
        at('b', '2026-10-30T12:05:00Z'),
      ],
      'system',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]!.head.metadata.name).toBe('new')
    expect(rows[0]!.rest).toHaveLength(2)
  })
})

describe('run identity and limits', () => {
  it('keeps the run key stable when a new head arrives', () => {
    const before = collapseRuns(
      [at('a', '2026-10-30T12:10:00Z'), at('b', '2026-10-30T12:05:00Z')],
      'system',
    )
    const after = collapseRuns(
      [
        at('new', '2026-10-30T12:12:00Z'),
        at('a', '2026-10-30T12:10:00Z'),
        at('b', '2026-10-30T12:05:00Z'),
      ],
      'system',
    )
    expect(after[0]!.head.metadata.name).toBe('new')
    expect(after[0]!.key).toBe(before[0]!.key)
  })

  it('applies limit to visible rows after folding', () => {
    const items = [
      at('a', '2026-10-30T12:10:00Z'),
      at('b', '2026-10-30T12:05:00Z'),
      at('c', '2026-10-30T12:00:00Z'),
      at('d', '2026-10-30T11:00:00Z', { resourceUid: 'r2' }),
      at('e', '2026-10-30T10:00:00Z', { resourceUid: 'r3' }),
    ]
    expect(limitByRows(items, 'system', 2).map(x => x.metadata.name)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ])
    expect(limitByRows(items, 'none', 2).map(x => x.metadata.name)).toEqual(['a', 'b'])
  })
})
