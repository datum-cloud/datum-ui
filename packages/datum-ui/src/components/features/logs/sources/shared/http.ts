import type { ActivityScope } from '../../../activity/types'
import { ActivityApiError } from '../../../activity/client/errors'
import { activityScopePath } from '../../../activity/utils/scope'

export type SourceFetch = (input: string, init?: RequestInit) => Promise<Response>

/** Options shared by `createEventsHttpClient` and `createAuditLogsHttpClient`. */
export interface SourceHttpClientOptions {
  /**
   * Where the API root is reached: a same-origin proxy prefix (`/api/proxy`)
   * or an absolute origin (`https://api.example.com`). Scope paths and API
   * paths are appended to it.
   */
  baseUrl: string
  /** Defaults to the global `fetch`. Inject one for auth, proxies or tests. */
  fetch?: SourceFetch
  /** Extra headers on every request. A function is called per request (rotating tokens). */
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
  /** Path from `baseUrl` to a scope's control plane. Defaults to `activityScopePath`. */
  scopePath?: (scope: ActivityScope) => string
}

/** The Activity API group/version path. */
export const ACTIVITY_API_PATH = '/apis/activity.miloapis.com/v1alpha1'

/** A non-2xx response as an `ActivityApiError`, with the Kubernetes Status `message` when there is one. */
export async function readSourceError(res: Response, path: string): Promise<ActivityApiError> {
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

/** The plumbing both clients share: URLs per scope, headers, JSON POSTs and GETs. */
export function createSourceTransport(options: SourceHttpClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const doFetch: SourceFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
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

  /** `path` is from the scope's control plane, e.g. `/apis/activity.miloapis.com/v1alpha1/eventqueries`. */
  const url = (scope: ActivityScope, path: string) => `${baseUrl}${scopePath(scope)}${path}`

  return {
    url,
    async post<T>(scope: ActivityScope, path: string, body: unknown, signal: AbortSignal): Promise<T> {
      const res = await doFetch(url(scope, path), {
        method: 'POST',
        headers: await headersFor({ 'Content-Type': 'application/json', 'Accept': 'application/json' }),
        body: JSON.stringify(body),
        signal,
      })
      if (!res.ok)
        throw await readSourceError(res, path)
      return (await res.json()) as T
    },
    async get(scope: ActivityScope, path: string, signal: AbortSignal): Promise<Response> {
      const res = await doFetch(url(scope, path), {
        headers: await headersFor({ Accept: 'application/json' }),
        signal,
      })
      if (!res.ok)
        throw await readSourceError(res, path)
      return res
    },
  }
}

/**
 * The server's messages for a continue token it won't honour
 * (internal/storage in milo-os/activity): expired, malformed, or issued for
 * other query parameters. They come back as a 422.
 */
const CURSOR_REJECTED = /cursor (?:expired|format is invalid|because query parameters changed)|cannot (?:decode|use) (?:pagination )?cursor/i

/** An expired or rejected continue token: start over from the first page. */
export function isRejectedCursor(error: unknown): boolean {
  if (!(error instanceof ActivityApiError))
    return false
  if (error.status === 410)
    return true
  return error.status >= 400 && error.status < 500 && CURSOR_REJECTED.test(error.message)
}
