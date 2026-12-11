'use client'

import { useCallback, useEffect, useState } from 'react'
import { useLatestRef } from '../../../../hooks/use-latest-ref'
import { toError, withRetry } from '../client/retry'

interface RequestState<T> {
  /** Id (`token:key`) of the last request that finished. */
  settled: string | null
  key: string | null
  data: T | undefined
  error: Error | null
}

export interface ActivityRequestResult<T> {
  /** Result for the current key; undefined while it loads or after an error. */
  data: T | undefined
  error: Error | null
  /** First load for this key: nothing to show yet. */
  isLoading: boolean
  /** A request is in flight. */
  isFetching: boolean
  refresh: () => void
}

/**
 * One abortable request per `key` (null = disabled). The request is aborted
 * when the key changes or the component unmounts, and a response for an old
 * key is dropped. `run` is read at request time, so it can be inline.
 */
export function useActivityRequest<T>(
  key: string | null,
  run: (signal: AbortSignal) => Promise<T>,
  retry = 2,
): ActivityRequestResult<T> {
  const [token, setToken] = useState(0)
  const [state, setState] = useState<RequestState<T>>({ settled: null, key: null, data: undefined, error: null })
  const runRef = useLatestRef(run)
  const id = key === null ? null : `${token}:${key}`

  useEffect(() => {
    if (key === null || id === null)
      return
    const controller = new AbortController()
    const { signal } = controller
    withRetry(() => runRef.current(signal), signal, retry).then(
      (data) => {
        if (!signal.aborted)
          setState({ settled: id, key, data, error: null })
      },
      (error) => {
        if (!signal.aborted)
          setState(s => ({ settled: id, key, data: s.key === key ? s.data : undefined, error: toError(error) }))
      },
    )
    return () => controller.abort()
  }, [id, key, retry, runRef])

  const refresh = useCallback(() => setToken(t => t + 1), [])
  const current = key !== null && state.key === key
  const isFetching = id !== null && state.settled !== id
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    isLoading: isFetching && !(current && state.data !== undefined),
    isFetching,
    refresh,
  }
}
