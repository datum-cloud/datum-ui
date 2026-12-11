import type { K8sEvent } from '../sources/events/types'
import type { SourceWatchEvent } from '../sources/shared/use-source-watch'
import { describe, expect, it, vi } from 'vitest'
import { ActivityApiError, isActivityForbidden } from '../../activity/client/errors'
import { createAuditLogsHttpClient } from '../sources/audit-logs/client'
import { createEventsHttpClient } from '../sources/events/client'
import { isRejectedCursor } from '../sources/shared/http'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function recorder(respond: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string, init?: RequestInit, body?: any }[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return respond(url, init)
  })
  return { fetch, calls }
}

const signal = new AbortController().signal
const event: K8sEvent = {
  metadata: { name: 'api.1', namespace: 'default', uid: 'e1' },
  reason: 'BackOff',
  type: 'Warning',
  note: 'Back-off restarting failed container',
  regarding: { kind: 'Pod', name: 'api', namespace: 'default', apiVersion: 'v1' },
}

describe('createEventsHttpClient', () => {
  it('posts an EventQuery to each scope\'s control plane and unwraps EventRecords', async () => {
    const { fetch, calls } = recorder(() => json({
      kind: 'EventQuery',
      status: { results: [{ kind: 'EventRecord', metadata: event.metadata, event }], continue: 'next-1' },
    }))
    const client = createEventsHttpClient({ baseUrl: '/api/proxy/', fetch })

    const page = await client.list({
      scope: { type: 'project', projectId: 'p 1' },
      startTime: 'now-24h',
      endTime: 'now',
      fieldSelector: 'type=Warning',
      limit: 50,
      continue: 'tok',
    }, { signal })

    expect(calls[0]!.url).toBe('/api/proxy/apis/resourcemanager.miloapis.com/v1alpha1/projects/p%201/control-plane/apis/activity.miloapis.com/v1alpha1/eventqueries')
    expect(calls[0]!.init?.method).toBe('POST')
    expect(calls[0]!.body).toEqual({
      apiVersion: 'activity.miloapis.com/v1alpha1',
      kind: 'EventQuery',
      spec: { startTime: 'now-24h', endTime: 'now', limit: 50, fieldSelector: 'type=Warning', continue: 'tok' },
    })
    expect(page.items).toEqual([event])
    expect(page.continue).toBe('next-1')
  })

  it('uses the API root for platform scope and leaves optional fields out', async () => {
    const { fetch, calls } = recorder(() => json({ status: {} }))
    const client = createEventsHttpClient({ baseUrl: 'https://api.example.com', fetch })
    const page = await client.list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 10 }, { signal })
    expect(calls[0]!.url).toBe('https://api.example.com/apis/activity.miloapis.com/v1alpha1/eventqueries')
    expect(calls[0]!.body.spec).toEqual({ startTime: 'now-1h', endTime: 'now', limit: 10 })
    expect(page).toEqual({ items: [], continue: undefined })
  })

  it('routes org and user scopes, or through a custom scopePath', async () => {
    const { fetch, calls } = recorder(() => json({ status: {} }))
    const client = createEventsHttpClient({ baseUrl: '', fetch })
    await client.list({ scope: { type: 'org', orgId: 'acme' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal })
    await client.list({ scope: { type: 'user', userId: 'u1' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal })
    expect(calls[0]!.url).toContain('/organizations/acme/control-plane/apis/activity.miloapis.com/v1alpha1/eventqueries')
    expect(calls[1]!.url).toContain('/apis/iam.miloapis.com/v1alpha1/users/u1/control-plane/')

    const custom = createEventsHttpClient({ baseUrl: '/gw', fetch, scopePath: s => (s.type === 'project' ? `/p/${s.projectId}` : '') })
    await custom.list({ scope: { type: 'project', projectId: 'x' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal })
    expect(calls[2]!.url).toBe('/gw/p/x/apis/activity.miloapis.com/v1alpha1/eventqueries')
  })

  it('refuses scope ids that would resolve elsewhere, before any request', async () => {
    const { fetch } = recorder(() => json({}))
    const client = createEventsHttpClient({ baseUrl: '', fetch })
    await expect(client.list({ scope: { type: 'project', projectId: '..' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal }))
      .rejects
      .toMatchObject({ status: 400 })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('maps non-2xx responses to ActivityApiError with the Status message', async () => {
    const { fetch } = recorder(() => json({ kind: 'Status', message: 'eventqueries is forbidden' }, 403))
    const client = createEventsHttpClient({ baseUrl: '', fetch })
    const failure = await client.list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal }).catch(e => e)
    expect(failure).toBeInstanceOf(ActivityApiError)
    expect(failure).toMatchObject({ status: 403, message: 'eventqueries is forbidden' })
    expect(isActivityForbidden(failure)).toBe(true)

    const plain = recorder(() => new Response('upstream died', { status: 502 }))
    const failed = await createEventsHttpClient({ baseUrl: '', fetch: plain.fetch })
      .list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal })
      .catch(e => e)
    expect(failed).toMatchObject({ status: 502 })
    expect(failed.message).toContain('Request failed (502)')
  })

  it('sends headers from a function on every request, and passes the abort signal', async () => {
    const { fetch, calls } = recorder(() => json({ status: {} }))
    let n = 0
    const client = createEventsHttpClient({ baseUrl: '', fetch, headers: () => ({ Authorization: `Bearer t${++n}` }) })
    const controller = new AbortController()
    await client.list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal: controller.signal })
    await client.list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal: controller.signal })
    expect(new Headers(calls[0]!.init?.headers).get('Authorization')).toBe('Bearer t1')
    expect(new Headers(calls[1]!.init?.headers).get('Authorization')).toBe('Bearer t2')
    expect(new Headers(calls[0]!.init?.headers).get('Content-Type')).toBe('application/json')
    expect(calls[0]!.init?.signal).toBe(controller.signal)
  })

  it('posts an EventFacetQuery and keys the result by field', async () => {
    const { fetch, calls } = recorder(() => json({
      status: { facets: [{ field: 'reason', values: [{ value: 'BackOff', count: 4 }] }, { field: 'type' }] },
    }))
    const client = createEventsHttpClient({ baseUrl: '', fetch })
    const facets = await client.facets!({ scope: { type: 'platform' }, fields: ['reason', 'type'], startTime: 'now-7d', endTime: 'now', limit: 25 }, { signal })
    expect(calls[0]!.url).toBe('/apis/activity.miloapis.com/v1alpha1/eventfacetqueries')
    expect(calls[0]!.body.spec).toEqual({
      timeRange: { start: 'now-7d', end: 'now' },
      facets: [{ field: 'reason', limit: 25 }, { field: 'type', limit: 25 }],
    })
    expect(facets).toEqual({ reason: [{ value: 'BackOff', count: 4 }], type: [] })
  })

  it('watches events.k8s.io at the scope, resuming from a resourceVersion', async () => {
    const lines = `${JSON.stringify({ type: 'ADDED', object: event })}\n${JSON.stringify({ type: 'DELETED', object: event })}\n`
    const { fetch, calls } = recorder(() => new Response(lines, { status: 200 }))
    const client = createEventsHttpClient({ baseUrl: '/api', fetch })
    const onOpen = vi.fn()
    const got: SourceWatchEvent<K8sEvent>[] = []
    for await (const e of client.watch!({ scope: { type: 'org', orgId: 'acme' }, resourceVersion: '42', onOpen }, { signal }))
      got.push(e)
    expect(calls[0]!.url).toBe('/api/apis/resourcemanager.miloapis.com/v1alpha1/organizations/acme/control-plane/apis/events.k8s.io/v1/events?watch=true&resourceVersion=42')
    expect(calls[0]!.init?.method).toBeUndefined()
    expect(onOpen).toHaveBeenCalledOnce()
    expect(got.map(e => e.type)).toEqual(['ADDED', 'DELETED'])
  })

  it('throws a typed error when the watch is refused', async () => {
    const { fetch } = recorder(() => json({ message: 'cannot watch events' }, 403))
    const client = createEventsHttpClient({ baseUrl: '', fetch })
    const it = client.watch!({ scope: { type: 'platform' } }, { signal })[Symbol.asyncIterator]()
    await expect(it.next()).rejects.toMatchObject({ status: 403 })
  })
})

describe('createAuditLogsHttpClient', () => {
  it('posts an AuditLogQuery with the CEL filter and continue token', async () => {
    const { fetch, calls } = recorder(() => json({ status: { results: [{ auditID: 'a1' }], continue: 'c2' } }))
    const client = createAuditLogsHttpClient({ baseUrl: '/api/internal', fetch })
    const page = await client.list({
      scope: { type: 'org', orgId: 'acme' },
      startTime: '2026-12-01T00:00:00Z',
      endTime: '2026-12-02T00:00:00Z',
      filter: 'verb == \'delete\'',
      limit: 100,
      continue: 'c1',
    }, { signal })
    expect(calls[0]!.url).toBe('/api/internal/apis/resourcemanager.miloapis.com/v1alpha1/organizations/acme/control-plane/apis/activity.miloapis.com/v1alpha1/auditlogqueries')
    expect(calls[0]!.body).toEqual({
      apiVersion: 'activity.miloapis.com/v1alpha1',
      kind: 'AuditLogQuery',
      spec: { startTime: '2026-12-01T00:00:00Z', endTime: '2026-12-02T00:00:00Z', limit: 100, filter: 'verb == \'delete\'', continue: 'c1' },
    })
    expect(page).toEqual({ items: [{ auditID: 'a1' }], continue: 'c2' })
  })

  it('treats an empty continue as the last page', async () => {
    const { fetch } = recorder(() => json({ status: { results: [], continue: '' } }))
    const page = await createAuditLogsHttpClient({ baseUrl: '', fetch })
      .list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal })
    expect(page.continue).toBeUndefined()
  })

  it('posts an AuditLogFacetsQuery with the host filter', async () => {
    const { fetch, calls } = recorder(() => json({ status: { facets: [{ field: 'verb', values: [{ value: 'get', count: 9 }] }] } }))
    const facets = await createAuditLogsHttpClient({ baseUrl: '', fetch }).facets!({
      scope: { type: 'project', projectId: 'p1' },
      fields: ['verb'],
      filter: '(objectRef.namespace == \'default\')',
      startTime: 'now-24h',
      endTime: 'now',
    }, { signal })
    expect(calls[0]!.url).toContain('/projects/p1/control-plane/apis/activity.miloapis.com/v1alpha1/auditlogfacetsqueries')
    expect(calls[0]!.body.spec).toEqual({
      timeRange: { start: 'now-24h', end: 'now' },
      filter: '(objectRef.namespace == \'default\')',
      facets: [{ field: 'verb' }],
    })
    expect(facets).toEqual({ verb: [{ value: 'get', count: 9 }] })
  })

  it('surfaces a rejected filter as a 422 with the server\'s message', async () => {
    const { fetch } = recorder(() => json({ message: 'spec.filter: field \'foo\' is not available for filtering' }, 422))
    const failure = await createAuditLogsHttpClient({ baseUrl: '', fetch })
      .list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 1, filter: 'foo == 1' }, { signal })
      .catch(e => e)
    expect(failure).toMatchObject({ status: 422 })
    expect(failure.message).toContain('not available for filtering')
  })
})

describe('isRejectedCursor', () => {
  it('recognises the server\'s cursor messages and 410', () => {
    expect(isRejectedCursor(new ActivityApiError(422, 'spec.continue: Invalid value: "x": cursor expired after 1h0m0s. Cursors are valid for 1h0m0s'))).toBe(true)
    expect(isRejectedCursor(new ActivityApiError(422, 'cursor format is invalid. Start a new query'))).toBe(true)
    expect(isRejectedCursor(new ActivityApiError(422, 'cannot use cursor because query parameters changed'))).toBe(true)
    expect(isRejectedCursor(new ActivityApiError(410, 'Gone'))).toBe(true)
    expect(isRejectedCursor(new ActivityApiError(401, 'token has expired'))).toBe(false)
    expect(isRejectedCursor(new ActivityApiError(503, 'cursor expired'))).toBe(false)
    expect(isRejectedCursor(new Error('cursor expired'))).toBe(false)
  })
})
