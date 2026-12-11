import type { ActivityClient, ActivityScope, ActivityWatchEvent } from '../types'
import { describe, expect, it, vi } from 'vitest'
import { ActivityApiError, isActivityForbidden, isExpiredContinue } from '../client/errors'
import { findActivityByName } from '../client/find-by-name'
import { createActivityHttpClient, readActivityWatchStream } from '../client/http-client'
import { activityScopePath } from '../utils/scope'

const signal = new AbortController().signal
const project: ActivityScope = { type: 'project', projectId: 'p 1' }

function listClient(hitInWindow: number | null, fail?: { status: number, message: string }) {
  const requests: { startTime: string, endTime: string, filter?: string }[] = []
  const client: ActivityClient = {
    list: async (request) => {
      requests.push(request)
      if (fail)
        throw new ActivityApiError(fail.status, fail.message)
      const items = requests.length - 1 === hitInWindow ? [{ metadata: { name: 'act-1' }, spec: {} } as never] : []
      return { items }
    },
  }
  return { client, requests }
}

describe('findActivityByName windowing', () => {
  it('steps back in 30-day windows and stops at the first hit', async () => {
    const { client, requests } = listClient(1)
    const found = await findActivityByName(client, project, 'act-\'1', { signal })
    expect(found?.metadata.name).toBe('act-1')
    expect(requests.map(s => [s.startTime, s.endTime])).toEqual([
      ['now-30d', 'now'],
      ['now-60d', 'now-30d'],
    ])
    expect(requests[0]!.filter).toBe('metadata.name == \'act-\\\'1\'')
  })

  it('returns undefined after the last window', async () => {
    const { client, requests } = listClient(null)
    expect(await findActivityByName(client, project, 'missing', { signal })).toBeUndefined()
    expect(requests).toHaveLength(3)
  })

  it('surfaces a window-too-large 400 as a config error', async () => {
    const { client } = listClient(null, { status: 400, message: 'time range exceeds maximum window of 7d' })
    await expect(findActivityByName(client, project, 'x', { signal })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('max-query-window'),
    })
    await expect(findActivityByName(client, project, 'x', { signal })).rejects.toBeInstanceOf(ActivityApiError)
  })

  it('passes other errors through', async () => {
    const { client } = listClient(null, { status: 403, message: 'forbidden' })
    await expect(findActivityByName(client, project, 'x', { signal })).rejects.toMatchObject({ status: 403 })
  })
})

describe('scope paths', () => {
  it('maps each scope to its control plane', () => {
    expect(activityScopePath(project)).toBe('/apis/resourcemanager.miloapis.com/v1alpha1/projects/p%201/control-plane')
    expect(activityScopePath({ type: 'org', orgId: 'acme' })).toBe('/apis/resourcemanager.miloapis.com/v1alpha1/organizations/acme/control-plane')
    expect(activityScopePath({ type: 'user', userId: 'u1' })).toBe('/apis/iam.miloapis.com/v1alpha1/users/u1/control-plane')
    expect(activityScopePath({ type: 'platform' })).toBe('')
  })

  it.each(['', '.', '..'])('refuses an id that would resolve elsewhere: %j', (id) => {
    for (const scope of [{ type: 'project', projectId: id }, { type: 'org', orgId: id }, { type: 'user', userId: id }] as const)
      expect(() => activityScopePath(scope)).toThrow(expect.objectContaining({ status: 400 }))
    // Dots inside an id are fine.
    expect(activityScopePath({ type: 'project', projectId: '...' })).toContain('/projects/.../')
  })
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function ndjson(chunks: string[], status = 200) {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks)
        controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream, { status })
}

describe('createActivityHttpClient', () => {
  it('posts an ActivityQuery to the scope path and maps the page', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return json({ ...body, status: { results: [{ metadata: { name: 'a' } }], continue: 'next' } })
    })
    const client = createActivityHttpClient({ baseUrl: '/api/proxy/', fetch })
    const page = await client.list(
      { scope: project, startTime: 'now-7d', endTime: 'now', limit: 30, filter: 'x == \'y\'', search: 'tls', continue: 'c1' },
      { signal },
    )
    expect(page).toEqual({ items: [{ metadata: { name: 'a' } }], continue: 'next' })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('/api/proxy/apis/resourcemanager.miloapis.com/v1alpha1/projects/p%201/control-plane/apis/activity.miloapis.com/v1alpha1/activityqueries')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      apiVersion: 'activity.miloapis.com/v1alpha1',
      kind: 'ActivityQuery',
      spec: { startTime: 'now-7d', endTime: 'now', limit: 30, filter: 'x == \'y\'', search: 'tls', continue: 'c1' },
    })
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
  })

  it('leaves out empty optional fields and treats an empty continue as the end', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => json({ ...JSON.parse(String(init?.body)), status: { continue: '' } }))
    const client = createActivityHttpClient({ baseUrl: '', fetch })
    const page = await client.list({ scope: { type: 'platform' }, startTime: 'now-1h', endTime: 'now', limit: 5 }, { signal })
    expect(page).toEqual({ items: [], continue: undefined })
    expect(fetch.mock.calls[0]![0]).toBe('/apis/activity.miloapis.com/v1alpha1/activityqueries')
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).spec).toEqual({ startTime: 'now-1h', endTime: 'now', limit: 5 })
  })

  it('resolves headers per request without overriding the host\'s own', async () => {
    let n = 0
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => json({ status: { results: [] } }))
    const client = createActivityHttpClient({
      baseUrl: '',
      fetch,
      headers: async () => ({ Authorization: `Bearer t${++n}`, Accept: 'application/vnd.custom' }),
    })
    const request = { scope: project, startTime: 'now-1h', endTime: 'now', limit: 1 }
    await client.list(request, { signal })
    await client.list(request, { signal })
    const headers = fetch.mock.calls.map(call => new Headers(call[1]?.headers))
    expect(headers.map(h => h.get('Authorization'))).toEqual(['Bearer t1', 'Bearer t2'])
    expect(headers[0]!.get('Accept')).toBe('application/vnd.custom')
  })

  it('throws ActivityApiError with the server message', async () => {
    const fetch = vi.fn(async () => json({ kind: 'Status', code: 403, message: 'activityqueries is forbidden' }, 403))
    const client = createActivityHttpClient({ baseUrl: '', fetch })
    const error = await client.list({ scope: project, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal }).catch(e => e)
    expect(error).toBeInstanceOf(ActivityApiError)
    expect(error).toMatchObject({ status: 403, message: 'activityqueries is forbidden' })
    expect(isActivityForbidden(error)).toBe(true)
  })

  it('falls back to a generic message for non-JSON errors', async () => {
    const fetch = vi.fn(async () => new Response('bad gateway', { status: 502 }))
    const client = createActivityHttpClient({ baseUrl: '', fetch })
    await expect(client.list({ scope: project, startTime: 'now-1h', endTime: 'now', limit: 1 }, { signal }))
      .rejects
      .toMatchObject({ status: 502, message: 'Request failed (502): /activityqueries' })
  })

  it('queries facets and keys values by field', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return json({ ...body, status: { facets: [{ field: 'spec.resource.kind', values: [{ value: 'Secret', count: 2 }] }, { field: 'spec.actor.name' }] } })
    })
    const client = createActivityHttpClient({ baseUrl: '', fetch })
    const facets = await client.facets!(
      { scope: project, fields: ['spec.resource.kind', 'spec.actor.name'], startTime: 'now-7d', endTime: 'now', limit: 50, filter: 'a' },
      { signal },
    )
    expect(facets).toEqual({ 'spec.resource.kind': [{ value: 'Secret', count: 2 }], 'spec.actor.name': [] })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toMatch(/\/activityfacetqueries$/)
    expect(JSON.parse(String(init?.body)).spec).toEqual({
      timeRange: { start: 'now-7d', end: 'now' },
      filter: 'a',
      facets: [{ field: 'spec.resource.kind', limit: 50 }, { field: 'spec.actor.name', limit: 50 }],
    })
  })

  it('streams watch events from newline-delimited JSON split across chunks', async () => {
    const event = (name: string): ActivityWatchEvent => ({ type: 'ADDED', object: { metadata: { name }, spec: {} } as never })
    const lines = `${JSON.stringify(event('a'))}\n${JSON.stringify(event('b'))}\n${JSON.stringify(event('c'))}`
    const fetch = vi.fn(async (_url: string) => ndjson([lines.slice(0, 10), lines.slice(10, 60), lines.slice(60)]))
    const onOpen = vi.fn()
    const client = createActivityHttpClient({ baseUrl: '/p', fetch })
    const seen: string[] = []
    for await (const e of client.watch!({ scope: project, fieldSelector: 'spec.changeSource=human', resourceVersion: '42', onOpen }, { signal }))
      seen.push(e.object.metadata.name)
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(onOpen).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetch.mock.calls[0]![0]), 'http://x')
    expect(url.pathname).toMatch(/\/apis\/activity\.miloapis\.com\/v1alpha1\/activities$/)
    expect(Object.fromEntries(url.searchParams)).toEqual({ watch: 'true', fieldSelector: 'spec.changeSource=human', resourceVersion: '42' })
  })

  it('fails a watch before opening on a non-2xx response', async () => {
    const fetch = vi.fn(async () => json({ message: 'nope' }, 401))
    const onOpen = vi.fn()
    const client = createActivityHttpClient({ baseUrl: '', fetch })
    const iterate = async () => {
      for await (const _ of client.watch!({ scope: project, onOpen }, { signal })) {
        // drain
      }
    }
    await expect(iterate()).rejects.toMatchObject({ status: 401, message: 'nope' })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('skips blank lines in a watch stream', async () => {
    const out: string[] = []
    for await (const e of readActivityWatchStream(ndjson(['\n{"type":"BOOKMARK","object":{"metadata":{"name":"b"}}}\n\n']).body!))
      out.push(e.type)
    expect(out).toEqual(['BOOKMARK'])
  })
})

describe('error helpers', () => {
  it('spots expired continue tokens', () => {
    expect(isExpiredContinue(new ActivityApiError(410, 'gone'))).toBe(true)
    expect(isExpiredContinue(new ActivityApiError(400, 'continue token expired'))).toBe(true)
    expect(isExpiredContinue(new ActivityApiError(500, 'boom'))).toBe(false)
  })

  it('only treats the API\'s continue-token rejections as expired', () => {
    expect(isExpiredContinue(new ActivityApiError(422, 'the continue token expired after 1h0m0s. Tokens are valid for 1h0m0s.'))).toBe(true)
    expect(isExpiredContinue(new ActivityApiError(400, 'the continue token is invalid. Remove the continue parameter'))).toBe(true)
    expect(isExpiredContinue(new ActivityApiError(400, 'query parameters changed since the continue token was issued'))).toBe(true)
    expect(isExpiredContinue(new ActivityApiError(401, 'token has expired'))).toBe(false)
    expect(isExpiredContinue(new ActivityApiError(400, 'cannot continue'))).toBe(false)
    expect(isExpiredContinue(new ActivityApiError(503, 'the continue token expired'))).toBe(false)
    expect(isExpiredContinue(new Error('continue token expired'))).toBe(false)
  })
})
