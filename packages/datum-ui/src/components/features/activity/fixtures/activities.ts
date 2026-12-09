/**
 * Realistic activities spread across a week: people, a service account and
 * controllers; creates, updates and deletes across several kinds;
 * field changes, related objects, summary links, display names and avatars
 * (one deliberately broken). Timestamps are relative to `now`, so day headers
 * read Today / Yesterday / ….
 */
import type {
  Activity,
  ActivityActor,
  ActivityInterface,
  ActivityLink,
  FieldChange,
  ResourceRef,
} from '../types'

const MIN = 60_000

/** Local stand-ins for login-provider avatars (no external requests). */
function avatar(bg: string, fg: string): string {
  const svg
    = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">`
      + `<rect width="64" height="64" fill="${bg}"/>`
      + `<circle cx="32" cy="25" r="12" fill="${fg}"/>`
      + `<path d="M10 62c2-14 11-21 22-21s20 7 22 21z" fill="${fg}"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const ACTORS = {
  // displayName + working avatar (the processor knows this user).
  alice: {
    type: 'user',
    name: 'alice@acme.dev',
    email: 'alice@acme.dev',
    displayName: 'Alice Nguyen',
    avatarUrl: avatar('#4d6356', '#e6f59f'),
    uid: 'u-alice',
  },
  // displayName + a deliberately broken avatar (falls back to initials).
  ben: {
    type: 'user',
    name: 'ben@acme.dev',
    email: 'ben@acme.dev',
    displayName: 'Ben Ortiz',
    avatarUrl: '/avatars/does-not-exist.png',
    uid: 'u-ben',
  },
  sam: {
    type: 'user',
    name: 'sam@acme.dev',
    email: 'sam@acme.dev',
    displayName: 'Sam Rivera',
    avatarUrl: avatar('#0c1d31', '#ecd0d0'),
    uid: 'u-sam',
  },
  // Two different people with the same (self-asserted) display name.
  jordan: {
    type: 'user',
    name: 'jordan.lee@acme.dev',
    email: 'jordan.lee@acme.dev',
    displayName: 'Jordan Lee',
    uid: 'u-jordan-acme',
  },
  jordanContractor: {
    type: 'user',
    name: 'jordan.lee@contractor.io',
    email: 'jordan.lee@contractor.io',
    displayName: 'Jordan Lee',
    uid: 'u-jordan-contractor',
  },
  // Neither (older activity / unknown user): email everywhere, email initials.
  priya: {
    type: 'user',
    name: 'priya@acme.dev',
    email: 'priya@acme.dev',
    uid: 'u-priya',
  },
  // A Milo service account (changeSource system), here driven by Terraform.
  deployer: {
    type: 'serviceaccount',
    name: 'deployer@acme-web.iam.datumapis.com',
    uid: 'sa-deployer',
  },
  gateway: { type: 'controller', name: 'gateway-controller', uid: 'c-gateway' },
  dns: { type: 'controller', name: 'dns-operator', uid: 'c-dns' },
  scheduler: { type: 'controller', name: 'compute-scheduler', uid: 'c-sched' },
} satisfies Record<string, ActivityActor>

type ActorKey = keyof typeof ACTORS

const RES = {
  apiGateway: {
    apiGroup: 'networking.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'HTTPProxy',
    name: 'api-gateway',
    namespace: 'default',
    uid: 'hp-api-gateway',
  },
  webFrontend: {
    apiGroup: 'networking.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'HTTPProxy',
    name: 'web-frontend',
    namespace: 'default',
    uid: 'hp-web-frontend',
  },
  domain: {
    apiGroup: 'networking.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'Domain',
    name: 'acme.dev',
    namespace: 'default',
    uid: 'dom-acme',
  },
  dnsWww: {
    apiGroup: 'dns.networking.miloapis.com',
    apiVersion: 'v1alpha1',
    kind: 'DNSRecordSet',
    name: 'www',
    namespace: 'default',
    uid: 'dns-www',
  },
  workload: {
    apiGroup: 'compute.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'Workload',
    name: 'web',
    namespace: 'default',
    uid: 'wl-web',
  },
  instance0: {
    apiGroup: 'compute.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'Instance',
    name: 'web-us-east-1-0',
    namespace: 'default',
    uid: 'in-web-0',
  },
  instance1: {
    apiGroup: 'compute.datumapis.com',
    apiVersion: 'v1alpha',
    kind: 'Instance',
    name: 'web-eu-west-1-0',
    namespace: 'default',
    uid: 'in-web-1',
  },
  secret: {
    apiGroup: '',
    apiVersion: 'v1',
    kind: 'Secret',
    name: 'tls-cert',
    namespace: 'default',
    uid: 'sec-tls',
  },
  exportPolicy: {
    apiGroup: 'telemetry.miloapis.com',
    apiVersion: 'v1alpha1',
    kind: 'ExportPolicy',
    name: 'logs-to-grafana',
    namespace: 'default',
    uid: 'ep-grafana',
  },
  invitation: {
    apiGroup: 'iam.miloapis.com',
    apiVersion: 'v1alpha1',
    kind: 'UserInvitation',
    name: 'dana-acme-dev',
    uid: 'inv-dana',
  },
} satisfies Record<string, ResourceRef>

type ResKey = keyof typeof RES

interface Spec {
  ago: number // minutes
  actor: ActorKey
  verb: string
  res: ResKey
  tail?: string
  changes?: FieldChange[]
  related?: ResKey[]
  origin?: 'audit' | 'event'
  /** Another user mentioned after the verb instead of a resource. */
  mentions?: ActorKey
  /** Client-reported interface; defaults per actor (see DEFAULT_INTERFACE). */
  iface?: ActivityInterface
  tenant?: { type: string, name: string }
}

/** How each fixture actor usually works. */
const DEFAULT_INTERFACE: Partial<Record<ActorKey, ActivityInterface>> = {
  alice: { type: 'console' },
  ben: { type: 'cli', client: 'datumctl' },
  sam: { type: 'mcp', client: 'datum-network-mcp' },
  priya: { type: 'api', client: 'go-http-client' },
  jordan: { type: 'console' },
  deployer: { type: 'terraform', client: 'terraform-provider-datum' },
  gateway: { type: 'controller', client: 'gateway-controller' },
  dns: { type: 'controller', client: 'dns-operator' },
  scheduler: { type: 'controller', client: 'compute' },
}

const SPECS: Spec[] = [
  // A change with one field, by someone whose record has no display name.
  {
    ago: 20,
    actor: 'priya',
    verb: 'updated',
    res: 'domain',
    tail: 'verification settings',
    changes: [{ field: 'spec.verification.method', old: 'dns', new: 'http' }],
  },
  // A service-account change via the API (not Terraform).
  {
    ago: 33,
    actor: 'deployer',
    verb: 'patched',
    res: 'webFrontend',
    iface: { type: 'api', client: 'service-account' },
    changes: [{ field: 'metadata.labels.release', old: '41', new: '42' }],
  },
  // kubectl over the CLI, and an older record with no interface at all.
  {
    ago: 41,
    actor: 'ben',
    verb: 'updated',
    res: 'secret',
    iface: { type: 'cli', client: 'kubectl' },
  },
  { ago: 7 * 60, actor: 'priya', verb: 'updated', res: 'domain', iface: { type: 'unknown' } },
  // A run of repeated system events (folds behind "+3 similar").
  ...[54, 57, 61, 66].map((ago): Spec => ({
    ago,
    actor: 'dns',
    verb: 'updated',
    res: 'dnsWww',
    tail: 'record to 203.0.113.10',
    origin: 'event',
  })),
  {
    ago: 75,
    actor: 'jordan',
    verb: 'invited',
    res: 'invitation',
    mentions: 'jordanContractor',
    tail: 'to project acme-web',
  },
  {
    ago: 2,
    actor: 'gateway',
    verb: 'updated',
    res: 'apiGateway',
    tail: 'status to Ready',
    origin: 'event',
  },
  {
    ago: 4,
    actor: 'alice',
    verb: 'updated',
    res: 'apiGateway',
    changes: [
      {
        field: 'spec.rules[0].backends[0].endpoint',
        old: 'https://api-v1.internal',
        new: 'https://api-v2.internal',
      },
    ],
  },
  {
    ago: 11,
    actor: 'scheduler',
    verb: 'created',
    res: 'instance1',
    related: ['workload'],
    origin: 'event',
  },
  {
    ago: 12,
    actor: 'deployer',
    verb: 'updated',
    res: 'workload',
    changes: [
      {
        field: 'spec.template.spec.runtime.sandbox.containers[0].image',
        old: 'ghcr.io/acme/web:1.41.0',
        new: 'ghcr.io/acme/web:1.42.0',
      },
      { field: 'spec.placements[0].scaleSettings.minReplicas', old: '1', new: '2' },
    ],
  },
  { ago: 38, actor: 'ben', verb: 'created', res: 'exportPolicy' },
  {
    ago: 52,
    actor: 'dns',
    verb: 'updated',
    res: 'dnsWww',
    tail: 'record to 203.0.113.10',
    origin: 'event',
  },
  { ago: 95, actor: 'priya', verb: 'created', res: 'dnsWww' },
  { ago: 140, actor: 'alice', verb: 'deleted', res: 'secret' },
  {
    ago: 190,
    actor: 'gateway',
    verb: 'updated',
    res: 'webFrontend',
    tail: 'certificate',
    origin: 'event',
  },
  { ago: 26 * 60, actor: 'ben', verb: 'created', res: 'webFrontend' },
  {
    ago: 26 * 60 + 5,
    actor: 'gateway',
    verb: 'updated',
    res: 'domain',
    tail: 'verification to Verified',
    origin: 'event',
  },
  { ago: 27 * 60, actor: 'priya', verb: 'added', res: 'domain' },
  {
    ago: 28 * 60,
    actor: 'scheduler',
    verb: 'created',
    res: 'instance0',
    related: ['workload'],
    origin: 'event',
  },
  { ago: 28 * 60 + 2, actor: 'alice', verb: 'created', res: 'workload' },
  {
    ago: 30 * 60,
    actor: 'alice',
    verb: 'updated',
    res: 'exportPolicy',
    changes: [{ field: 'spec.sinks[0].target.endpoint', new: 'https://otlp.grafana.net' }],
  },
  {
    ago: 6 * 60,
    actor: 'priya',
    verb: 'updated',
    res: 'domain',
    // Covers every change shape: add, removal, empty, long multi-line, plain.
    changes: [
      { field: 'spec.tls.certificateRef.name', old: 'acme-dev-2025', new: 'acme-dev-2026' },
      { field: 'metadata.annotations.owner', old: 'team-web' },
      { field: 'spec.verification.dnsRecord.ttl', new: '300' },
      { field: 'metadata.labels.environment', old: '', new: 'production' },
      {
        field: 'spec.verification.txtRecord.value',
        old: 'datum-verify=4f1c0a9e2b7d4c3a8e6f5b1d2c9a7e0f',
        new: 'datum-verify=9b2e6c1f0a3d4e8b7c5a2f1e0d9c8b7a\nv=spf1 include:_spf.acme.dev ~all\nexpires=2027-01-01T00:00:00Z',
      },
    ],
  },
  { ago: 2 * 1440 + 60, actor: 'ben', verb: 'removed', res: 'invitation' },
  { ago: 2 * 1440 + 90, actor: 'sam', verb: 'created', res: 'invitation' },
  {
    ago: 2 * 1440 + 200,
    actor: 'gateway',
    verb: 'updated',
    res: 'apiGateway',
    tail: 'status to Programmed',
    origin: 'event',
  },
  { ago: 2 * 1440 + 210, actor: 'alice', verb: 'created', res: 'apiGateway' },
  {
    ago: 3 * 1440 + 30,
    actor: 'deployer',
    verb: 'updated',
    res: 'workload',
    changes: [
      {
        field: 'spec.template.spec.runtime.sandbox.containers[0].image',
        old: 'ghcr.io/acme/web:1.40.2',
        new: 'ghcr.io/acme/web:1.41.0',
      },
    ],
  },
  { ago: 3 * 1440 + 400, actor: 'dns', verb: 'created', res: 'dnsWww', origin: 'event' },
  {
    ago: 4 * 1440 + 15,
    actor: 'ben',
    verb: 'updated',
    res: 'secret',
    changes: [{ field: 'data.tls.crt', old: '(redacted)', new: '(redacted)' }],
  },
  { ago: 4 * 1440 + 20, actor: 'ben', verb: 'created', res: 'secret' },
  {
    ago: 5 * 1440 + 120,
    actor: 'sam',
    verb: 'patched',
    res: 'domain',
    changes: [{ field: 'metadata.labels.team', old: 'web', new: 'platform' }],
  },
  {
    ago: 5 * 1440 + 600,
    actor: 'scheduler',
    verb: 'deleted',
    res: 'instance0',
    related: ['workload'],
    origin: 'event',
  },
  {
    ago: 6 * 1440 + 100,
    actor: 'alice',
    verb: 'updated',
    res: 'webFrontend',
    changes: [{ field: 'spec.hostnames[1]', new: 'www.acme.dev' }],
  },
]

/**
 * The actor's mention as the server emits it: the summary keeps the verified
 * email (actor.name), and a link to the iam User carries the display name.
 * Controllers and service accounts get no User link.
 */
function userLink(key: ActorKey): ActivityLink | undefined {
  const a: ActivityActor = ACTORS[key]
  if (a.type !== 'user')
    return undefined
  return {
    marker: a.name,
    resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: a.uid ?? a.name },
    ...(a.displayName ? { displayName: a.displayName } : {}),
  }
}

function build(spec: Spec, index: number, now: number): Activity {
  const actor: ActivityActor = ACTORS[spec.actor]
  const resource: ResourceRef = RES[spec.res]
  const marker = `${resource.kind} ${resource.name}`
  const object = spec.mentions ? ACTORS[spec.mentions].name : marker
  const summary = `${actor.name} ${spec.verb} ${object}${spec.tail ? ` ${spec.tail}` : ''}`
  const actorLink = userLink(spec.actor)
  const mentionLink = spec.mentions ? userLink(spec.mentions) : undefined
  // Controllers and service accounts are system changes.
  const system = actor.type === 'controller' || actor.type === 'serviceaccount'
  const ts = new Date(now - spec.ago * MIN - index * 7_000).toISOString()
  const related = spec.related?.map(k => RES[k])
  return {
    apiVersion: 'activity.miloapis.com/v1alpha1',
    kind: 'Activity',
    metadata: {
      name: `act-${String(index).padStart(3, '0')}`,
      namespace: 'default',
      uid: `act-uid-${index}`,
      creationTimestamp: ts,
      resourceVersion: String(1000 + index),
    },
    spec: {
      summary,
      changeSource: system ? 'system' : 'human',
      actor,
      resource,
      links: [
        ...(actorLink ? [actorLink] : []),
        ...(mentionLink ? [mentionLink] : [{ marker, resource }]),
        ...(related ?? []).map(r => ({ marker: `${r.kind} ${r.name}`, resource: r })),
      ],
      related,
      tenant: spec.tenant ?? { type: 'project', name: 'acme-web' },
      interface: spec.iface ?? DEFAULT_INTERFACE[spec.actor],
      changes: spec.changes,
      origin: {
        type: spec.origin ?? 'audit',
        id: `${spec.origin ?? 'audit'}-${(0x5F3A + index * 977).toString(16)}`,
      },
      source: system
        ? { planeType: 'edge', cluster: 'edge-us-east-1', region: 'us-east-1' }
        : { planeType: 'management' },
    },
  }
}

/** The fixture feed, newest first, timestamped relative to `now`. */
export function createActivityFixtures(now: number = Date.now()): Activity[] {
  return SPECS.map((spec, index) => build(spec, index, now)).sort(
    (a, b) => Date.parse(b.metadata.creationTimestamp!) - Date.parse(a.metadata.creationTimestamp!),
  )
}

/** Fixture feed timestamped at module load. */
export const activityFixtures: Activity[] = createActivityFixtures()

/**
 * A feed made to show threads: runs of changes by one actor through one
 * interface (a person at the CLI, a controller, a service account under
 * Terraform), with single rows between them.
 */
const THREAD_SPECS: Spec[] = [
  { ago: 3, actor: 'ben', verb: 'created', res: 'exportPolicy' },
  {
    ago: 5,
    actor: 'ben',
    verb: 'updated',
    res: 'webFrontend',
    changes: [
      { field: 'spec.rules[0].matches[0].path.value', old: '/', new: '/app' },
      { field: 'spec.hostnames[1]', new: 'www.acme.dev' },
      { field: 'metadata.labels.release', old: '41', new: '42' },
    ],
  },
  { ago: 8, actor: 'ben', verb: 'updated', res: 'secret' },
  { ago: 9, actor: 'ben', verb: 'created', res: 'dnsWww' },
  { ago: 12, actor: 'ben', verb: 'updated', res: 'domain', tail: 'verification settings' },
  { ago: 14, actor: 'ben', verb: 'deleted', res: 'instance1' },
  {
    ago: 20,
    actor: 'alice',
    verb: 'updated',
    res: 'apiGateway',
    changes: [{ field: 'spec.rules[0].backends[0].endpoint', old: 'http://10.0.0.4:8080', new: 'http://10.0.0.9:8080' }],
  },
  { ago: 24, actor: 'gateway', verb: 'updated', res: 'apiGateway', tail: 'status to Ready', origin: 'event' },
  { ago: 25, actor: 'gateway', verb: 'updated', res: 'webFrontend', tail: 'status to Ready', origin: 'event' },
  { ago: 27, actor: 'gateway', verb: 'updated', res: 'domain', tail: 'status to Verified', origin: 'event' },
  { ago: 31, actor: 'deployer', verb: 'updated', res: 'workload', changes: [{ field: 'spec.template.spec.containers[0].image', old: 'web:41', new: 'web:42' }] },
  { ago: 33, actor: 'deployer', verb: 'patched', res: 'webFrontend' },
  { ago: 40, actor: 'jordan', verb: 'updated', res: 'domain', tail: 'verification settings' },
  { ago: 26 * 60, actor: 'scheduler', verb: 'created', res: 'instance0', related: ['workload'], origin: 'event' },
  { ago: 26 * 60 + 1, actor: 'scheduler', verb: 'created', res: 'instance1', related: ['workload'], origin: 'event' },
  // The same resource four times within minutes: folds behind "+3 similar" inside the thread.
  ...[26 * 60 + 3, 26 * 60 + 4, 26 * 60 + 6, 26 * 60 + 9].map((ago): Spec => ({
    ago,
    actor: 'scheduler',
    verb: 'updated',
    res: 'workload',
    tail: 'status to Progressing',
    origin: 'event',
  })),
  { ago: 27 * 60, actor: 'priya', verb: 'created', res: 'dnsWww' },
  { ago: 27 * 60 + 2, actor: 'priya', verb: 'updated', res: 'domain' },
  { ago: 28 * 60, actor: 'sam', verb: 'created', res: 'invitation' },
]

/**
 * Activities that fall into threads, newest first, timestamped relative to
 * `now`. Named `act-800`, `act-801`, … in that order.
 */
export function createActivityThreadFixtures(now: number = Date.now()): Activity[] {
  return THREAD_SPECS.map((spec, index) => {
    const activity = build(spec, 800 + index, now)
    activity.metadata.creationTimestamp = new Date(now - spec.ago * MIN - index * 1000).toISOString()
    return activity
  })
}

/** Specs the fake watch stream cycles through (timestamped on emit). */
const LIVE_SPECS: Spec[] = [
  { ago: 0, actor: 'gateway', verb: 'updated', res: 'apiGateway', tail: 'status to Ready', origin: 'event' },
  {
    ago: 0,
    actor: 'alice',
    verb: 'updated',
    res: 'webFrontend',
    changes: [{ field: 'spec.rules[0].matches[0].path.value', old: '/', new: '/app' }],
  },
  { ago: 0, actor: 'scheduler', verb: 'created', res: 'instance0', related: ['workload'], origin: 'event' },
  { ago: 0, actor: 'priya', verb: 'deleted', res: 'exportPolicy' },
]

let liveCounter = 0

/** A new activity timestamped now, cycling through a few realistic changes. */
export function nextLiveActivityFixture(now: number = Date.now()): Activity {
  const spec = LIVE_SPECS[liveCounter % LIVE_SPECS.length]!
  const activity = build(spec, 500 + liveCounter, now)
  liveCounter += 1
  activity.metadata.creationTimestamp = new Date(now).toISOString()
  return activity
}

/** The resources the fixtures refer to, for resource-scoped demos. */
export const ACTIVITY_FIXTURE_RESOURCES = RES
