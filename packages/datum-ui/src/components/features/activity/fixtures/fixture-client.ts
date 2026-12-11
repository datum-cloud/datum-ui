/**
 * FIXTURES ONLY. An in-memory `ActivityClient` for stories, demos and tests:
 * list (CEL filter via the fixture evaluator, search, time range, continue
 * tokens), facets, and a watch that emits a new activity every few seconds.
 */
import type {
  Activity,
  ActivityClient,
  ActivityFacetsResult,
  ActivityWatchEvent,
  ActivityWatchEventType,
} from '../types'
import { ActivityApiError } from '../client/errors'
import { resolveActivityTimeBound } from '../utils/time-range'
import { createActivityFixtures, nextLiveActivityFixture } from './activities'
import { activityCelEnv, evaluateActivityCel } from './mock-cel'

export type ActivityFixtureScenario = 'fixtures' | 'empty' | 'forbidden' | 'error' | 'slow' | 'pending'

export interface ActivityFixtureClientOptions {
  /** Served activities, newest first. Default `createActivityFixtures()`. */
  activities?: Activity[]
  /**
   * Default `fixtures`. `slow` adds latency; `forbidden` / `error` fail every
   * call; `pending` never answers (until the scenario is changed and the
   * request made again), for holding a loading state on screen.
   */
  scenario?: ActivityFixtureScenario
  /** Delay before list/facets resolve. Default 350ms (2500ms for `slow`). */
  latencyMs?: number
  /** Emit a new activity on open watches every N ms; 0 never does. Default 8000. */
  liveEveryMs?: number
  /** Makes the next live activity. Default `nextLiveActivityFixture`. */
  nextLive?: () => Activity
}

export interface ActivityFixtureClient extends ActivityClient {
  /** Activities currently served, newest first (live ones are prepended). */
  readonly activities: readonly Activity[]
  /** Push an event to every open watch; ADDED also stores the activity. */
  emit: (activity: Activity, type?: ActivityWatchEventType) => void
  scenario: ActivityFixtureScenario
  /** Open watch streams (tests). */
  readonly watchers: number
}

/** Never resolves; rejects when the request is aborted, like a real one would. */
function hang(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted)
      reject(signal.reason)
    else
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    }, { once: true })
  })
}

function fieldValue(activity: Activity, path: string): string {
  const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], activity)
  return value === undefined || value === null ? '' : String(value)
}

export function createActivityFixtureClient(options: ActivityFixtureClientOptions = {}): ActivityFixtureClient {
  let store = [...(options.activities ?? createActivityFixtures())]
  const liveEveryMs = options.liveEveryMs ?? 8_000
  const nextLive = options.nextLive ?? (() => nextLiveActivityFixture())
  const subscribers = new Set<(event: ActivityWatchEvent) => void>()
  let ticker: ReturnType<typeof setTimeout> | undefined
  const state = { scenario: options.scenario ?? 'fixtures' as ActivityFixtureScenario }

  const latency = () => options.latencyMs ?? (state.scenario === 'slow' ? 2_500 : 350)

  const failure = (): ActivityApiError | undefined => {
    if (state.scenario === 'forbidden')
      return new ActivityApiError(403, 'activityqueries.activity.miloapis.com is forbidden')
    if (state.scenario === 'error')
      return new ActivityApiError(503, 'Activity storage is unavailable (ClickHouse timeout)')
    return undefined
  }

  const select = (filter: string | undefined, search: string | undefined, start: string, end: string) => {
    if (state.scenario === 'empty')
      return []
    const now = Date.now()
    const from = resolveActivityTimeBound(start, now)?.getTime() ?? 0
    const to = resolveActivityTimeBound(end, now)?.getTime() ?? now
    return store.filter((a) => {
      const t = Date.parse(a.metadata.creationTimestamp ?? '')
      if (t < from || t > to + 60_000)
        return false
      if (search && !a.spec.summary.toLowerCase().includes(search.toLowerCase()))
        return false
      if (!filter)
        return true
      try {
        return evaluateActivityCel(filter, activityCelEnv(a))
      }
      catch (err) {
        console.warn('[activity fixtures] CEL not understood by the fixture evaluator:', filter, err)
        return true
      }
    })
  }

  const send = (event: ActivityWatchEvent) => {
    for (const push of subscribers)
      push(event)
  }

  const emit = (activity: Activity, type: ActivityWatchEventType = 'ADDED') => {
    if (type === 'ADDED')
      store = [activity, ...store]
    send({ type, object: activity })
  }

  const tick = () => {
    ticker = undefined
    if (subscribers.size === 0 || liveEveryMs <= 0)
      return
    emit(nextLive())
    ticker = setTimeout(tick, liveEveryMs)
  }

  return {
    get scenario() {
      return state.scenario
    },

    set scenario(value) {
      state.scenario = value
    },

    get activities() {
      return store
    },

    get watchers() {
      return subscribers.size
    },

    emit,

    async list(request, { signal }) {
      if (state.scenario === 'pending')
        await hang(signal)
      await sleep(latency(), signal)
      const fail = failure()
      if (fail)
        throw fail
      const all = select(request.filter, request.search, request.startTime, request.endTime)
      const offset = Number(request.continue ?? 0)
      const items = all.slice(offset, offset + request.limit)
      const next = offset + request.limit < all.length ? String(offset + request.limit) : undefined
      return { items, continue: next }
    },

    async facets(request, { signal }) {
      if (state.scenario === 'pending')
        await hang(signal)
      await sleep(latency(), signal)
      const fail = failure()
      if (fail)
        throw fail
      const items = select(request.filter, undefined, request.startTime, request.endTime)
      const out: ActivityFacetsResult = {}
      for (const field of request.fields) {
        const counts = new Map<string, number>()
        for (const a of items) {
          const value = fieldValue(a, field)
          if (value)
            counts.set(value, (counts.get(value) ?? 0) + 1)
        }
        out[field] = [...counts.entries()]
          .sort((x, y) => y[1] - x[1])
          .slice(0, request.limit)
          .map(([value, count]) => ({ value, count }))
      }
      return out
    },

    async* watch(request, { signal }) {
      const fail = failure()
      if (fail)
        throw fail
      const source = /^spec\.changeSource=(.+)$/.exec(request.fieldSelector ?? '')?.[1]
      const queue: ActivityWatchEvent[] = []
      let wake: (() => void) | undefined
      const push = (event: ActivityWatchEvent) => {
        if (source && event.object?.spec?.changeSource !== source)
          return
        queue.push(event)
        wake?.()
      }
      const onAbort = () => wake?.()
      signal.addEventListener('abort', onAbort)
      subscribers.add(push)
      if (!ticker && liveEveryMs > 0)
        ticker = setTimeout(tick, liveEveryMs)
      request.onOpen?.()
      try {
        while (!signal.aborted) {
          const event = queue.shift()
          if (event) {
            yield event
            continue
          }
          await new Promise<void>((resolve) => {
            wake = resolve
          })
          wake = undefined
        }
      }
      finally {
        subscribers.delete(push)
        signal.removeEventListener('abort', onAbort)
        if (subscribers.size === 0 && ticker) {
          clearTimeout(ticker)
          ticker = undefined
        }
      }
    },
  }
}
