import { activityErrorStatus, isAbortError } from './errors'

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    }, { once: true })
  })
}

/**
 * Run a request, retrying transient failures with exponential backoff (1s,
 * 2s, 4s…, capped at 30s). Never retries 4xx (permission, validation, an
 * expired continue token) or an abort.
 */
export async function withRetry<T>(run: () => Promise<T>, signal: AbortSignal, retries: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run()
    }
    catch (err) {
      const status = activityErrorStatus(err)
      if (signal.aborted || isAbortError(err) || attempt >= retries || (status !== undefined && status >= 400 && status < 500))
        throw err
      await sleep(Math.min(30_000, 1000 * 2 ** attempt), signal)
    }
  }
}

export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}
