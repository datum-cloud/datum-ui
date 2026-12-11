import type { EventsClient, K8sEvent } from '../sources/events/types'
/**
 * FIXTURES ONLY. Kubernetes events shaped like `EventQuery` results
 * (events.k8s.io/v1), and an in-memory `EventsClient` that honours field
 * selectors, time ranges, continue tokens and facets, and streams new
 * events on its watch.
 */
import type { SourceWatchEvent, SourceWatchEventType } from '../sources/shared/use-source-watch'
import type { SourceFixtureScenario } from './shared'
import { ActivityApiError } from '../../activity/client/errors'
import { resolveActivityTimeBound } from '../../activity/utils/time-range'
import { EVENT_FACET_PATHS, eventLastSeen, eventSource } from '../sources/events/model'
import { fixtureFailure, hang, sleep } from './shared'

export type { SourceFixtureScenario } from './shared'

interface Template {
  type: 'Normal' | 'Warning'
  reason: string
  note: string
  kind: string
  apiVersion: string
  name: string
  namespace: string
  controller: string
  count?: number
  action?: string
  related?: { kind: string, name: string, apiVersion: string }
}

const TEMPLATES: readonly Template[] = [
  { type: 'Normal', reason: 'Scheduled', note: 'Successfully assigned default/web-7f9c6d-2kx8z to node-us-east-1a', kind: 'Pod', apiVersion: 'v1', name: 'web-7f9c6d-2kx8z', namespace: 'default', controller: 'default-scheduler', action: 'Binding', related: { kind: 'Node', name: 'node-us-east-1a', apiVersion: 'v1' } },
  { type: 'Normal', reason: 'Pulled', note: 'Container image "ghcr.io/acme/web:1.42.0" already present on machine', kind: 'Pod', apiVersion: 'v1', name: 'web-7f9c6d-2kx8z', namespace: 'default', controller: 'kubelet' },
  { type: 'Warning', reason: 'BackOff', note: 'Back-off restarting failed container api in pod api-5d8b7c-q9wfx_default', kind: 'Pod', apiVersion: 'v1', name: 'api-5d8b7c-q9wfx', namespace: 'default', controller: 'kubelet', count: 14 },
  { type: 'Warning', reason: 'FailedMount', note: 'MountVolume.SetUp failed for volume "tls" : secret "api-tls" not found', kind: 'Pod', apiVersion: 'v1', name: 'api-5d8b7c-q9wfx', namespace: 'default', controller: 'kubelet', count: 6 },
  { type: 'Normal', reason: 'ScalingReplicaSet', note: 'Scaled up replica set web-7f9c6d to 3', kind: 'Deployment', apiVersion: 'apps/v1', name: 'web', namespace: 'default', controller: 'deployment-controller' },
  { type: 'Normal', reason: 'Programmed', note: 'HTTPProxy is programmed on 12 edge locations', kind: 'HTTPProxy', apiVersion: 'networking.datumapis.com/v1alpha', name: 'api-gateway', namespace: 'default', controller: 'network-services-operator' },
  { type: 'Warning', reason: 'BackendUnreachable', note: 'Origin 10.0.4.12:8443 refused the connection', kind: 'HTTPProxy', apiVersion: 'networking.datumapis.com/v1alpha', name: 'api-gateway', namespace: 'default', controller: 'network-services-operator', count: 3 },
  { type: 'Normal', reason: 'Issued', note: 'Certificate issued for api.acme.dev', kind: 'Certificate', apiVersion: 'cert-manager.io/v1', name: 'api-acme-dev', namespace: 'default', controller: 'cert-manager-certificates-issuing' },
  { type: 'Warning', reason: 'DNSZoneNotReady', note: 'Zone acme.dev is not delegated to Datum nameservers yet', kind: 'DNSZone', apiVersion: 'dns.networking.miloapis.com/v1alpha1', name: 'acme-dev', namespace: 'default', controller: 'dns-operator', count: 22 },
  { type: 'Normal', reason: 'Ready', note: 'Workload web is available in 3 locations', kind: 'Workload', apiVersion: 'compute.datumapis.com/v1alpha', name: 'web', namespace: 'default', controller: 'workload-controller' },
  { type: 'Warning', reason: 'QuotaExceeded', note: 'Requested 8 vCPU exceeds the project quota of 6 vCPU', kind: 'Workload', apiVersion: 'compute.datumapis.com/v1alpha', name: 'batch', namespace: 'jobs', controller: 'quota-controller' },
  { type: 'Normal', reason: 'Killing', note: 'Stopping container api', kind: 'Pod', apiVersion: 'v1', name: 'api-5d8b7c-q9wfx', namespace: 'default', controller: 'kubelet' },
]

const MINUTE = 60_000

/** One event per template, spaced out over the last few days, newest first. */
export function createEventFixtures(now = Date.now(), copies = 4): K8sEvent[] {
  const events: K8sEvent[] = []
  let n = 0
  for (let copy = 0; copy < copies; copy++) {
    for (const t of TEMPLATES) {
      const last = now - (n * 37 + copy * 5) * MINUTE - (n % 7) * 13_000
      const first = last - (t.count ? t.count * 4 * MINUTE : 0)
      const uid = `0b1e${String(n).padStart(4, '0')}-6a2c-4f1e-9d3b-${String(1000 + n).padStart(12, '0')}`
      events.push(makeEvent(t, uid, new Date(first).toISOString(), new Date(last).toISOString(), copy))
      n++
    }
  }
  return events
}

function makeEvent(t: Template, uid: string, first: string, last: string, copy = 0): K8sEvent {
  const name = `${t.name}.${uid.slice(0, 8)}${copy}`
  return {
    apiVersion: 'events.k8s.io/v1',
    kind: 'Event',
    metadata: { name, namespace: t.namespace, uid, creationTimestamp: first },
    eventTime: first,
    reason: t.reason,
    note: t.note,
    type: t.type,
    action: t.action,
    reportingController: t.controller,
    reportingInstance: `${t.controller}-${copy}`,
    regarding: { kind: t.kind, apiVersion: t.apiVersion, name: t.name, namespace: t.namespace, uid: `res-${t.kind.toLowerCase()}-${t.name}` },
    ...(t.related ? { related: { ...t.related, uid: `res-${t.related.kind.toLowerCase()}-${t.related.name}` } } : {}),
    ...(t.count ? { series: { count: t.count, lastObservedTime: last } } : {}),
  }
}

let liveCounter = 0

/** A new event happening now, for the fixture watch. */
export function nextLiveEventFixture(now = Date.now()): K8sEvent {
  const t = TEMPLATES[liveCounter % TEMPLATES.length]!
  liveCounter++
  const ts = new Date(now).toISOString()
  return makeEvent(t, `live-${now}-${liveCounter}`, ts, ts)
}

export interface EventsFixtureClientOptions {
  /** Served events, newest first. Default `createEventFixtures()`. */
  events?: K8sEvent[]
  scenario?: SourceFixtureScenario
  /** Delay before list and facets resolve. Default 300ms (2500ms for `slow`). */
  latencyMs?: number
  /** Emit a new event on open watches every N ms; 0 never does. Default 6000. */
  liveEveryMs?: number
  /** Leave out `watch` (a client that can't stream). */
  noWatch?: boolean
}

export interface EventsFixtureClient extends EventsClient {
  readonly events: readonly K8sEvent[]
  /** Push an event to every open watch; ADDED also stores it. */
  emit: (event: K8sEvent, type?: SourceWatchEventType) => void
  scenario: SourceFixtureScenario
  /** Requests made, for tests. */
  readonly requests: { fieldSelector?: string, continue?: string, startTime: string, endTime: string }[]
}

const SELECTOR_READERS: Record<string, (e: K8sEvent) => string | undefined> = {
  'type': e => e.type,
  'reason': e => e.reason,
  'regarding.kind': e => e.regarding?.kind,
  'regarding.namespace': e => e.regarding?.namespace,
  'regarding.name': e => e.regarding?.name,
  'source.component': e => eventSource(e),
}

/** Field selector terms (`a=b,c!=d`) as a predicate, like the server's parser. */
function selectorMatcher(selector: string | undefined): (e: K8sEvent) => boolean {
  if (!selector)
    return () => true
  const terms = selector.split(',').map((part) => {
    const neq = part.indexOf('!=')
    const [field, value, negate] = neq >= 0
      ? [part.slice(0, neq), part.slice(neq + 2), true]
      : [part.slice(0, part.indexOf('=')), part.slice(part.indexOf('=') + 1), false]
    return { read: SELECTOR_READERS[field.trim()], value: value.trim(), negate }
  })
  return e => terms.every(({ read, value, negate }) => !read || ((read(e) ?? '') === value) !== negate)
}

export function createEventsFixtureClient(options: EventsFixtureClientOptions = {}): EventsFixtureClient {
  let store = [...(options.events ?? createEventFixtures())]
  const liveEveryMs = options.liveEveryMs ?? 6_000
  const subscribers = new Set<(event: SourceWatchEvent<K8sEvent>) => void>()
  const state = { scenario: options.scenario ?? 'fixtures' as SourceFixtureScenario }
  const requests: EventsFixtureClient['requests'] = []
  let ticker: ReturnType<typeof setInterval> | undefined
  let rv = 1000
  const latency = () => options.latencyMs ?? (state.scenario === 'slow' ? 2_500 : 300)

  const select = (selector: string | undefined, start: string, end: string) => {
    if (state.scenario === 'empty')
      return []
    const now = Date.now()
    const from = resolveActivityTimeBound(start, now)?.getTime() ?? 0
    const to = resolveActivityTimeBound(end, now)?.getTime() ?? now
    const match = selectorMatcher(selector)
    return store.filter((e) => {
      const t = Date.parse(eventLastSeen(e) ?? '')
      return t >= from && t <= to + MINUTE && match(e)
    })
  }

  const send = (event: SourceWatchEvent<K8sEvent>) => {
    for (const push of subscribers)
      push(event)
  }

  const client: EventsFixtureClient = {
    get events() {
      return store
    },
    get requests() {
      return requests
    },
    get scenario() {
      return state.scenario
    },
    set scenario(value) {
      state.scenario = value
    },
    emit(event, type = 'ADDED') {
      const stamped = { ...event, metadata: { ...event.metadata, resourceVersion: String(++rv) } }
      if (type === 'ADDED')
        store = [stamped, ...store]
      send({ type, object: stamped })
    },
    async list(request, { signal }) {
      requests.push({ fieldSelector: request.fieldSelector, continue: request.continue, startTime: request.startTime, endTime: request.endTime })
      if (state.scenario === 'pending')
        return hang(signal)
      await sleep(latency(), signal)
      const failed = fixtureFailure(state.scenario, 'eventqueries')
      if (failed)
        throw failed
      if (request.continue && !/^offset:\d+$/.test(request.continue))
        throw new ActivityApiError(422, 'cursor format is invalid. Start a new query')
      const offset = request.continue ? Number(request.continue.slice(7)) : 0
      const all = select(request.fieldSelector, request.startTime, request.endTime)
      const items = all.slice(offset, offset + request.limit)
      const next = offset + request.limit
      return { items, continue: next < all.length ? `offset:${next}` : undefined }
    },
    async facets(request, { signal }) {
      if (state.scenario === 'pending')
        return hang(signal)
      await sleep(latency(), signal)
      const failed = fixtureFailure(state.scenario, 'eventfacetqueries')
      if (failed)
        throw failed
      const rows = select(undefined, request.startTime, request.endTime)
      const out: Record<string, { value: string, count: number }[]> = {}
      const readers: Record<string, (e: K8sEvent) => string | undefined> = {
        ...SELECTOR_READERS,
        [EVENT_FACET_PATHS.source]: e => eventSource(e),
      }
      for (const field of request.fields) {
        const counts = new Map<string, number>()
        for (const e of rows) {
          const v = readers[field]?.(e)
          if (v)
            counts.set(v, (counts.get(v) ?? 0) + 1)
        }
        out[field] = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, request.limit ?? 20).map(([value, count]) => ({ value, count }))
      }
      return out
    },
    ...(options.noWatch
      ? {}
      : {
          async* watch(request, { signal }) {
            if (state.scenario === 'forbidden')
              throw new ActivityApiError(403, 'events.events.k8s.io is forbidden: cannot watch')
            if (state.scenario === 'pending')
              return
            const queue: SourceWatchEvent<K8sEvent>[] = []
            let wake: (() => void) | undefined
            const push = (event: SourceWatchEvent<K8sEvent>) => {
              queue.push(event)
              wake?.()
            }
            subscribers.add(push)
            if (liveEveryMs > 0 && !ticker)
              ticker = setInterval(() => client.emit(nextLiveEventFixture()), liveEveryMs)
            request.onOpen?.()
            try {
              while (!signal.aborted) {
                if (queue.length === 0) {
                  await new Promise<void>((resolve) => {
                    wake = resolve
                    signal.addEventListener('abort', () => resolve(), { once: true })
                  })
                  wake = undefined
                  continue
                }
                yield queue.shift()!
              }
            }
            finally {
              subscribers.delete(push)
              if (subscribers.size === 0 && ticker) {
                clearInterval(ticker)
                ticker = undefined
              }
            }
          },
        }),
  }
  return client
}
