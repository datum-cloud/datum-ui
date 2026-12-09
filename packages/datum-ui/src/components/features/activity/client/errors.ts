/** A non-2xx Activity API response. `status` is the HTTP status. */
export class ActivityApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ActivityApiError'
    this.status = status
  }
}

/** HTTP status carried by an error (any error with a numeric `status`), if any. */
export function activityErrorStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status: unknown }).status
    if (typeof status === 'number')
      return status
  }
  return undefined
}

/** 401 / 403: the viewer can't read this scope. Render as restricted, don't retry. */
export function isActivityForbidden(error: unknown): boolean {
  const status = activityErrorStatus(error)
  return status === 401 || status === 403
}

/**
 * The server's messages for a continue token it won't honour
 * (internal/storage/clickhouse.go in milo-os/activity): expired, invalid, or
 * issued for different query parameters.
 */
const CONTINUE_REJECTED = /continue token (?:expired|is invalid|was issued)/i

/**
 * An expired or invalid continue token: start the feed over from the first
 * page. 410 Gone, or a 4xx carrying the API's continue-token message. Other
 * errors that merely mention "expired" (a 401 "token has expired") don't count.
 * (Today the ActivityQuery endpoint reports a bad token as a generic 503; the
 * feed's "second failure starts over" rule covers that case.)
 */
export function isExpiredContinue(error: unknown): boolean {
  const status = activityErrorStatus(error)
  if (status === 410)
    return true
  return status !== undefined && status >= 400 && status < 500
    && error instanceof Error && CONTINUE_REJECTED.test(error.message)
}

/** The request was aborted (input change, unmount). */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}
