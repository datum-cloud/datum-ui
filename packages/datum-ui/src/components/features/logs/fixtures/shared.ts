/** FIXTURES ONLY. Bits the events and audit-log fixture clients share. */
import { ActivityApiError } from '../../activity/client/errors'

/**
 * `fixtures` serves the data; `empty` serves nothing; `forbidden` and
 * `error` fail every call (403 / 503); `slow` adds latency; `pending` never
 * answers, to hold a loading state on screen.
 */
export type SourceFixtureScenario = 'fixtures' | 'empty' | 'forbidden' | 'error' | 'slow' | 'pending'

/** Never resolves; rejects when the request is aborted, like a real one would. */
export function hang(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted)
      reject(signal.reason)
    else
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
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

/** The error a failing scenario throws, if any. */
export function fixtureFailure(scenario: SourceFixtureScenario, resource: string): ActivityApiError | undefined {
  if (scenario === 'forbidden')
    return new ActivityApiError(403, `${resource}.activity.miloapis.com is forbidden`)
  if (scenario === 'error')
    return new ActivityApiError(503, 'Failed to execute query. Please try again later or contact support for help.')
  return undefined
}
