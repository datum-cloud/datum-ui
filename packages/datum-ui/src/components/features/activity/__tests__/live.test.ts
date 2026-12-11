import { describe, expect, it, vi } from 'vitest'
import {
  createAnnouncer,
  flattenActivityPages,
  mergeStreamed,
  presentHeld,
  runGapFill,
} from '../utils/live'
import { inTimeRange } from '../utils/time-range'
import { makeActivity, names } from './helpers'

function at(name: string, minute: number) {
  return makeActivity({ name, timestamp: new Date(Date.UTC(2026, 9, 30, 12, minute)).toISOString() })
}

describe('mergeStreamed', () => {
  const fetched = [at('b', 10), at('a', 5)]

  it('prepends streamed items newer than the newest fetched, deduped by uid', () => {
    const merged = mergeStreamed(fetched, [at('b', 10), at('c', 20), at('d', 15)])
    expect(names(merged)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('keeps streamed items across a refetch that does not have them yet', () => {
    const refetched = [at('b', 10), at('a', 5)]
    expect(names(mergeStreamed(refetched, [at('c', 20)]))).toEqual(['c', 'b', 'a'])
  })

  it('places each streamed item in its time position and drops deleted ones', () => {
    const merged = mergeStreamed(fetched, [at('old', 1), at('c', 20)], new Set(['uid-a']))
    expect(names(merged)).toEqual(['c', 'b', 'old'])
  })

  it('inserts a late item between the fetched rows it falls between', () => {
    // Fetched b (10) and a (5): a late item at 7 goes between them.
    expect(names(mergeStreamed(fetched, [at('late', 7)]))).toEqual(['b', 'late', 'a'])
  })

  it('returns streamed items when nothing was fetched', () => {
    expect(names(mergeStreamed([], [at('c', 20)]))).toEqual(['c'])
  })

  it('returns the fetched list itself when there is nothing to merge', () => {
    expect(mergeStreamed(fetched, [])).toBe(fetched)
  })
})

describe('flattenActivityPages', () => {
  it('concatenates pages and drops duplicates across page boundaries', () => {
    const pages = [{ items: [at('c', 3), at('b', 2)] }, { items: [at('b', 2), at('a', 1)] }]
    expect(names(flattenActivityPages(pages))).toEqual(['c', 'b', 'a'])
  })
})

describe('runGapFill', () => {
  it('adds the first page while the stream is open', async () => {
    const added: string[] = []
    await runGapFill(async () => [at('a', 1)], new AbortController().signal, items => added.push(...names(items)))
    expect(added).toEqual(['a'])
  })

  it('drops a response that lands after the stream was torn down', async () => {
    const controller = new AbortController()
    let resolve!: (items: ReturnType<typeof at>[]) => void
    const pending = new Promise<ReturnType<typeof at>[]>((r) => {
      resolve = r
    })
    const added: string[] = []
    const run = runGapFill(() => pending, controller.signal, items => added.push(...names(items)))
    controller.abort()
    resolve([at('stale', 1)])
    await run
    expect(added).toEqual([])
  })

  it('swallows fetch errors', async () => {
    await expect(runGapFill(async () => {
      throw new Error('boom')
    }, new AbortController().signal, () => {})).resolves.toBeUndefined()
  })
})

describe('late-published activities', () => {
  // The watch delivers in publish order; a re-published audit activity keeps
  // its original (old) creationTimestamp. With nothing fetched, mergeStreamed
  // has no head to compare against, so the range filter is what drops it.
  it('are outside a 7-day range even when the fetched list is empty', () => {
    const now = Date.UTC(2026, 10, 2, 15)
    const old = makeActivity({ name: 'old', timestamp: new Date(now - 11 * 86_400_000).toISOString() })
    const fresh = makeActivity({ name: 'fresh', timestamp: new Date(now - 60_000).toISOString() })
    const visible = mergeStreamed([], [fresh, old]).filter(a => inTimeRange(a.metadata?.creationTimestamp, { start: 'now-7d' }, now))
    expect(names(visible)).toEqual(['fresh'])
  })
})

describe('held reconciliation', () => {
  it('counts only held ids still in the list', () => {
    expect(presentHeld(new Set(['a', 'b', 'gone']), new Set(['a', 'b', 'c']))).toBe(2)
    expect(presentHeld(new Set(), new Set(['a']))).toBe(0)
  })
})

describe('announcement throttle', () => {
  it('announces at once, then coalesces within 10s', () => {
    vi.useFakeTimers()
    try {
      const out: string[] = []
      const a = createAnnouncer(t => out.push(t), () => Date.now())
      a.announce(1)
      a.announce(3)
      a.announce(8, ' available above')
      expect(out).toEqual(['1 new activity'])
      vi.advanceTimersByTime(10_000)
      expect(out).toEqual(['1 new activity', '11 new activities available above'])
      vi.advanceTimersByTime(30_000)
      expect(out).toHaveLength(2)
    }
    finally {
      vi.useRealTimers()
    }
  })
})
