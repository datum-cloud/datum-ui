import type {
  Activity,
  ActivityClient,
  ActivityFacetQuery,
  ActivityFacetsResult,
  ActivityQuery,
  ActivityScope,
  ActivityWatchEvent,
} from '../types'
import { activityScopePath } from '../utils/scope'
import { ActivityApiError } from './errors'

export type ActivityFetch = (input: string, init?: RequestInit) => Promise<Response>

export interface ActivityHttpClientOptions {
  /**
   * Where the API root is reached: a same-origin proxy prefix (`/api/proxy`)
   * or an absolute origin (`https://api.example.com`). Scope paths and
   * `/apis/activity.miloapis.com/v1alpha1/…` are appended to it.
   */
  baseUrl: string
  /** Defaults to the global `fetch`. Inject one for auth, proxies or tests. */
  fetch?: ActivityFetch
  /** Extra headers on every request. A function is called per request (rotating tokens). */
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
  /** Path from `baseUrl` to a scope's control plane. Defaults to `activityScopePath`. */
  scopePath?: (scope: ActivityScope) => string
}

/** The Activity API group/version path, appended to a scope's control plane. */
export const ACTIVITY_API_PATH = '/apis/activity.miloapis.com/v1alpha1'

async function readError(res: Response, path: string): Promise<ActivityApiError> {
  let message = `Request failed (${res.status}): ${path}`
  try {
    const body = (await res.json()) as { message?: string }
    if (body?.message)
      message = body.message
  }
  catch {
    // Not JSON: keep the generic message.
  }
  return new ActivityApiError(res.status, message)
}

/** Parse a newline-delimited JSON body into watch events. */
export async function* readActivityWatchStream(body: ReadableStream<Uint8Array>): AsyncGenerator<ActivityWatchEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done)
        break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.trim())
          yield JSON.parse(line) as ActivityWatchEvent
      }
    }
    buffer += decoder.decode()
    if (buffer.trim())
      yield JSON.parse(buffer) as ActivityWatchEvent
  }
  finally {
    // Stops the body when the consumer breaks out early.
    reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/**
 * An `ActivityClient` over HTTP: `activityqueries` (list), `activityfacetqueries`
 * (facets) and `GET activities?watch=true` streamed as newline-delimited JSON.
 *
 * ```ts
 * const client = createActivityHttpClient({ baseUrl: '/api/proxy' })
 * ```
 *
 * Create it once (module scope or `useMemo`): the feed reads the latest client
 * on each request but doesn't refetch when only its identity changes.
 */
export function createActivityHttpClient(options: ActivityHttpClientOptions): ActivityClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const doFetch: ActivityFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const scopePath = options.scopePath ?? activityScopePath

  const headersFor = async (extra: Record<string, string>): Promise<Headers> => {
    const custom = typeof options.headers === 'function' ? await options.headers() : options.headers
    const headers = new Headers(custom)
    for (const [name, value] of Object.entries(extra)) {
      if (!headers.has(name))
        headers.set(name, value)
    }
    return headers
  }

  const url = (scope: ActivityScope, path: string) => `${baseUrl}${scopePath(scope)}${ACTIVITY_API_PATH}${path}`

  const post = async <T>(scope: ActivityScope, path: string, body: unknown, signal: AbortSignal): Promise<T> => {
    const res = await doFetch(url(scope, path), {
      method: 'POST',
      headers: await headersFor({ 'Content-Type': 'application/json', 'Accept': 'application/json' }),
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok)
      throw await readError(res, path)
    return (await res.json()) as T
  }

  return {
    async list(request, { signal }) {
      const body: ActivityQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'ActivityQuery',
        spec: {
          startTime: request.startTime,
          endTime: request.endTime,
          limit: request.limit,
          ...(request.filter ? { filter: request.filter } : {}),
          ...(request.search ? { search: request.search } : {}),
          ...(request.continue ? { continue: request.continue } : {}),
        },
      }
      const result = await post<ActivityQuery>(request.scope, '/activityqueries', body, signal)
      return {
        items: result.status?.results ?? ([] as Activity[]),
        continue: result.status?.continue || undefined,
      }
    },

    async facets(request, { signal }) {
      const body: ActivityFacetQuery = {
        apiVersion: 'activity.miloapis.com/v1alpha1',
        kind: 'ActivityFacetQuery',
        spec: {
          timeRange: { start: request.startTime, end: request.endTime },
          ...(request.filter ? { filter: request.filter } : {}),
          facets: request.fields.map(field => ({ field, ...(request.limit ? { limit: request.limit } : {}) })),
        },
      }
      const result = await post<ActivityFacetQuery>(request.scope, '/activityfacetqueries', body, signal)
      const out: ActivityFacetsResult = {}
      for (const facet of result.status?.facets ?? [])
        out[facet.field] = facet.values ?? []
      return out
    },

    async* watch(request, { signal }) {
      const params = new URLSearchParams({ watch: 'true' })
      if (request.fieldSelector)
        params.set('fieldSelector', request.fieldSelector)
      if (request.resourceVersion)
        params.set('resourceVersion', request.resourceVersion)
      const path = `/activities?${params.toString()}`
      const res = await doFetch(url(request.scope, path), {
        headers: await headersFor({ Accept: 'application/json' }),
        signal,
      })
      if (!res.ok)
        throw await readError(res, path)
      request.onOpen?.()
      if (!res.body)
        throw new Error('Watch response has no body')
      yield* readActivityWatchStream(res.body)
    },
  }
}
