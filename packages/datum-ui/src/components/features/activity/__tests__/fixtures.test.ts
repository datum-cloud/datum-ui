import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activityFixtures,
  createActivityFixtureClient,
  createActivityFixtures,
  nextLiveActivityFixture,
} from '../fixtures'
import { buildActivityCel } from '../utils/filters'

const scope = { type: 'project', projectId: 'p' } as const
const signal = new AbortController().signal

afterEach(() => vi.useRealTimers())

describe('activity fixtures', () => {
  it('are newest first and inside the last week', () => {
    const now = Date.parse('2026-11-12T12:00:00Z')
    const list = createActivityFixtures(now)
    const times = list.map(a => Date.parse(a.metadata.creationTimestamp!))
    expect([...times].sort((x, y) => y - x)).toEqual(times)
    expect(Math.min(...times)).toBeGreaterThan(now - 7 * 86_400_000)
    expect(activityFixtures.length).toBe(list.length)
    expect(nextLiveActivityFixture(now).metadata.creationTimestamp).toBe(new Date(now).toISOString())
  })

  it('serve filtered, paged lists and facets', async () => {
    const client = createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    const filter = buildActivityCel({ filters: { kinds: ['HTTPProxy'] } })
    const first = await client.list({ scope, filter, startTime: 'now-7d', endTime: 'now', limit: 3 }, { signal })
    expect(first.items.every(a => a.spec.resource.kind === 'HTTPProxy')).toBe(true)
    expect(first.continue).toBe('3')
    const facets = await client.facets!({ scope, fields: ['spec.resource.kind'], startTime: 'now-7d', endTime: 'now', limit: 2 }, { signal })
    expect(facets['spec.resource.kind']).toHaveLength(2)
  })

  it('fail every call in the forbidden scenario', async () => {
    const client = createActivityFixtureClient({ latencyMs: 0, scenario: 'forbidden' })
    await expect(client.list({ scope, startTime: 'now-7d', endTime: 'now', limit: 3 }, { signal })).rejects.toMatchObject({ status: 403 })
  })

  it('stream emitted and ticked activities until aborted', async () => {
    vi.useFakeTimers()
    const client = createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 1_000 })
    const controller = new AbortController()
    const onOpen = vi.fn()
    const iterator = client.watch!({ scope, onOpen, fieldSelector: 'spec.changeSource=human' }, { signal: controller.signal })[Symbol.asyncIterator]()
    const next = iterator.next()
    await vi.advanceTimersByTimeAsync(0)
    expect(onOpen).toHaveBeenCalled()
    const human = { ...client.activities.find(a => a.spec.changeSource === 'human')!, metadata: { name: 'x', uid: 'x' } }
    client.emit({ ...human, spec: { ...human.spec, changeSource: 'system' } })
    client.emit(human)
    expect((await next).value.object.metadata.name).toBe('x')
    expect(client.watchers).toBe(1)
    controller.abort()
    expect((await iterator.next()).done).toBe(true)
    expect(client.watchers).toBe(0)
  })
})
