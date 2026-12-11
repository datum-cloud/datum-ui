/**
 * FIXTURES ONLY. Audit events shaped like `AuditLogQuery` results
 * (audit.k8s.io/v1), and an in-memory `AuditLogsClient` that honours the CEL
 * `buildAuditLogCel` writes (through the fixture evaluator), time ranges,
 * continue tokens and facets.
 */
import type { AuditEvent, AuditLogsClient } from '../sources/audit-logs/types'
import type { SourceFixtureScenario } from './shared'
import { ActivityApiError } from '../../activity/client/errors'
import { evaluateActivityCel } from '../../activity/fixtures/mock-cel'
import { resolveActivityTimeBound } from '../../activity/utils/time-range'
import { fixtureFailure, hang, sleep } from './shared'

export type { SourceFixtureScenario } from './shared'

interface Template {
  verb: string
  resource: string
  apiGroup: string
  apiVersion: string
  namespace?: string
  name?: string
  subresource?: string
  user: string
  groups?: string[]
  code: number
  userAgent: string
  sourceIP: string
  message?: string
  request?: unknown
  response?: unknown
  annotations?: Record<string, string>
}

const ALICE = 'alice@acme.dev'
const BEN = 'ben@acme.dev'
const KUBECTL = 'kubectl/v1.31.2 (darwin/arm64) kubernetes/5864a46'
const DATUMCTL = 'datumctl/v0.9.4 (linux/amd64)'
const CONSOLE = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const CONTROLLER = 'network-services-operator/v0.14.0 (linux/amd64) kubernetes/controller'

const TEMPLATES: readonly Template[] = [
  {
    verb: 'create',
    resource: 'httpproxies',
    apiGroup: 'networking.datumapis.com',
    apiVersion: 'v1alpha',
    namespace: 'default',
    name: 'api-gateway',
    user: ALICE,
    groups: ['system:authenticated'],
    code: 201,
    userAgent: DATUMCTL,
    sourceIP: '203.0.113.24',
    request: { apiVersion: 'networking.datumapis.com/v1alpha', kind: 'HTTPProxy', metadata: { name: 'api-gateway' }, spec: { hostnames: ['api.acme.dev'] } },
    response: { apiVersion: 'networking.datumapis.com/v1alpha', kind: 'HTTPProxy', metadata: { name: 'api-gateway', uid: 'b1f0c2c4-2c9a-4d4e-8f34-5f1a0c2e9d11' } },
  },
  { verb: 'get', resource: 'secrets', apiGroup: '', apiVersion: 'v1', namespace: 'default', name: 'api-tls', user: BEN, code: 404, userAgent: KUBECTL, sourceIP: '198.51.100.7', message: 'secrets "api-tls" not found' },
  {
    verb: 'delete',
    resource: 'secrets',
    apiGroup: '',
    apiVersion: 'v1',
    namespace: 'default',
    name: 'old-tls',
    user: ALICE,
    code: 200,
    userAgent: CONSOLE,
    sourceIP: '203.0.113.24',
    annotations: { 'authorization.k8s.io/decision': 'allow', 'authorization.k8s.io/reason': 'RBAC: allowed by RoleBinding "admins/default"' },
  },
  { verb: 'list', resource: 'pods', apiGroup: '', apiVersion: 'v1', namespace: 'default', user: 'system:serviceaccount:monitoring:prometheus', code: 200, userAgent: 'Prometheus/2.53.0', sourceIP: '10.0.3.14' },
  { verb: 'patch', resource: 'deployments', apiGroup: 'apps', apiVersion: 'v1', namespace: 'default', name: 'web', user: BEN, code: 200, userAgent: KUBECTL, sourceIP: '198.51.100.7', request: { spec: { replicas: 3 } } },
  { verb: 'update', resource: 'httpproxies', subresource: 'status', apiGroup: 'networking.datumapis.com', apiVersion: 'v1alpha', namespace: 'default', name: 'api-gateway', user: 'system:serviceaccount:datum-system:network-services-operator', code: 200, userAgent: CONTROLLER, sourceIP: '10.0.1.9' },
  { verb: 'create', resource: 'workloads', apiGroup: 'compute.datumapis.com', apiVersion: 'v1alpha', namespace: 'jobs', name: 'batch', user: ALICE, code: 403, userAgent: DATUMCTL, sourceIP: '203.0.113.24', message: 'workloads.compute.datumapis.com is forbidden: exceeded quota' },
  { verb: 'watch', resource: 'events', apiGroup: 'events.k8s.io', apiVersion: 'v1', user: 'system:kube-controller-manager', code: 200, userAgent: 'kube-controller-manager/v1.31.2 (linux/amd64)', sourceIP: '10.0.0.2' },
  { verb: 'delete', resource: 'dnszones', apiGroup: 'dns.networking.miloapis.com', apiVersion: 'v1alpha1', namespace: 'default', name: 'staging-acme-dev', user: BEN, code: 500, userAgent: KUBECTL, sourceIP: '198.51.100.7', message: 'Internal error occurred: failed calling webhook "dnszones.dns.networking.miloapis.com"' },
  { verb: 'get', resource: 'pods', subresource: 'log', apiGroup: '', apiVersion: 'v1', namespace: 'default', name: 'api-5d8b7c-q9wfx', user: ALICE, code: 200, userAgent: KUBECTL, sourceIP: '203.0.113.24' },
]

const MINUTE = 60_000

function requestURI(t: Template): string {
  const base = t.apiGroup ? `/apis/${t.apiGroup}/${t.apiVersion}` : `/api/${t.apiVersion}`
  const ns = t.namespace ? `/namespaces/${t.namespace}` : ''
  const name = t.name ? `/${t.name}` : ''
  const sub = t.subresource ? `/${t.subresource}` : ''
  const watch = t.verb === 'watch' ? '?watch=true' : ''
  return `${base}${ns}/${t.resource}${name}${sub}${watch}`
}

function makeAuditEvent(t: Template, n: number, at: number): AuditEvent {
  const received = new Date(at).toISOString()
  const done = new Date(at + 12 + (n % 9) * 17).toISOString()
  return {
    apiVersion: 'audit.k8s.io/v1',
    kind: 'Event',
    level: t.request || t.response ? 'RequestResponse' : 'Metadata',
    auditID: `6f1c${String(n).padStart(4, '0')}-0d3e-4b8a-9c41-${String(5000 + n).padStart(12, '0')}`,
    stage: 'ResponseComplete',
    requestURI: requestURI(t),
    verb: t.verb,
    user: { username: t.user, uid: `uid-${t.user.replace(/\W+/g, '-')}`, groups: t.groups ?? ['system:authenticated'] },
    sourceIPs: [t.sourceIP],
    userAgent: t.userAgent,
    objectRef: {
      resource: t.resource,
      namespace: t.namespace,
      name: t.name,
      apiGroup: t.apiGroup,
      apiVersion: t.apiVersion,
      subresource: t.subresource,
    },
    responseStatus: {
      code: t.code,
      ...(t.code >= 400 ? { status: 'Failure', message: t.message, reason: t.code === 404 ? 'NotFound' : t.code === 403 ? 'Forbidden' : 'InternalError' } : {}),
    },
    ...(t.request ? { requestObject: t.request } : {}),
    ...(t.response ? { responseObject: t.response } : {}),
    requestReceivedTimestamp: received,
    stageTimestamp: done,
    annotations: t.annotations ?? { 'authorization.k8s.io/decision': t.code === 403 ? 'forbid' : 'allow' },
  }
}

/** Audit events cycling through the templates over the last few days, newest first. */
export function createAuditLogFixtures(now = Date.now(), copies = 6): AuditEvent[] {
  const out: AuditEvent[] = []
  let n = 0
  for (let copy = 0; copy < copies; copy++) {
    for (const t of TEMPLATES) {
      out.push(makeAuditEvent(t, n, now - (n * 23 + copy * 3) * MINUTE - (n % 5) * 7_000))
      n++
    }
  }
  return out
}

export interface AuditLogsFixtureClientOptions {
  /** Served audit events, newest first. Default `createAuditLogFixtures()`. */
  events?: AuditEvent[]
  scenario?: SourceFixtureScenario
  /** Delay before list and facets resolve. Default 300ms (2500ms for `slow`). */
  latencyMs?: number
}

export interface AuditLogsFixtureClient extends AuditLogsClient {
  readonly events: readonly AuditEvent[]
  scenario: SourceFixtureScenario
  /** Requests made, for tests. */
  readonly requests: { filter?: string, continue?: string, startTime: string, endTime: string }[]
}

function readPath(event: AuditEvent, path: string): string | undefined {
  const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], event)
  return value === undefined || value === null ? undefined : String(value)
}

export function createAuditLogsFixtureClient(options: AuditLogsFixtureClientOptions = {}): AuditLogsFixtureClient {
  const store = [...(options.events ?? createAuditLogFixtures())]
  const state = { scenario: options.scenario ?? 'fixtures' as SourceFixtureScenario }
  const requests: AuditLogsFixtureClient['requests'] = []
  const latency = () => options.latencyMs ?? (state.scenario === 'slow' ? 2_500 : 300)

  const select = (filter: string | undefined, start: string, end: string) => {
    if (state.scenario === 'empty')
      return []
    const now = Date.now()
    const from = resolveActivityTimeBound(start, now)?.getTime() ?? 0
    const to = resolveActivityTimeBound(end, now)?.getTime() ?? now
    return store.filter((e) => {
      const t = Date.parse(e.requestReceivedTimestamp ?? '')
      if (t < from || t > to + MINUTE)
        return false
      if (!filter)
        return true
      return evaluateActivityCel(filter, e as unknown as Record<string, unknown>)
    })
  }

  return {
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
    async list(request, { signal }) {
      requests.push({ filter: request.filter, continue: request.continue, startTime: request.startTime, endTime: request.endTime })
      if (state.scenario === 'pending')
        return hang(signal)
      await sleep(latency(), signal)
      const failed = fixtureFailure(state.scenario, 'auditlogqueries')
      if (failed)
        throw failed
      let rows: AuditEvent[]
      try {
        rows = select(request.filter, request.startTime, request.endTime)
      }
      catch (err) {
        throw new ActivityApiError(422, `AuditLogQuery.activity.miloapis.com is invalid: spec.filter: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (request.continue && !/^offset:\d+$/.test(request.continue))
        throw new ActivityApiError(422, 'cursor format is invalid. Start a new query')
      const offset = request.continue ? Number(request.continue.slice(7)) : 0
      const next = offset + request.limit
      return { items: rows.slice(offset, next), continue: next < rows.length ? `offset:${next}` : undefined }
    },
    async facets(request, { signal }) {
      if (state.scenario === 'pending')
        return hang(signal)
      await sleep(latency(), signal)
      const failed = fixtureFailure(state.scenario, 'auditlogfacetsqueries')
      if (failed)
        throw failed
      const rows = select(request.filter, request.startTime, request.endTime)
      const out: Record<string, { value: string, count: number }[]> = {}
      for (const field of request.fields) {
        const counts = new Map<string, number>()
        for (const e of rows) {
          const v = readPath(e, field)
          if (v !== undefined)
            counts.set(v, (counts.get(v) ?? 0) + 1)
        }
        out[field] = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, request.limit ?? 20).map(([value, count]) => ({ value, count }))
      }
      return out
    },
  }
}
