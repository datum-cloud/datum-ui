'use client'

import { useCallback, useEffect, useState } from 'react'
import { useLatestRef } from '../../../../../hooks/use-latest-ref'
import { activityErrorStatus, isActivityForbidden } from '../../../activity/client/errors'

export type SourceWatchEventType = 'ADDED' | 'MODIFIED' | 'DELETED' | 'BOOKMARK' | 'ERROR'

export interface SourceWatchEvent<T> {
  type: SourceWatchEventType
  object: T
}

export interface SourceWatchRequest {
  /** Resume after this resourceVersion (the last streamed item's). */
  resourceVersion?: string
  /** Call once the stream is open; the server sends nothing until something happens. */
  onOpen?: () => void
}

/**
 * State of a watch: `off` until enabled, `unavailable` once the server
 * refused it (401/403), `error` after repeated failures.
 */
export type SourceWatchStatus = 'off' | 'connecting' | 'live' | 'reconnecting' | 'error' | 'unavailable'

export interface UseSourceWatchOptions<T> {
  enabled: boolean
  /** The stream restarts, and its buffer empties, when this changes. Turning `enabled` off keeps the buffer. */
  streamKey: string
  watch: (request: SourceWatchRequest, options: { signal: AbortSignal }) => AsyncIterable<SourceWatchEvent<T>>
  /**
   * Page one of the same query, fetched once the stream opens (the first
   * time, after an error, and on return to a hidden tab) to cover what the
   * watch can't replay.
   */
  fetchLatest?: (signal: AbortSignal) => Promise<T[]>
  /** Client-side filter for streamed items (the watch is not filtered server-side). */
  accept: (item: T) => boolean
  identity: (item: T) => string | undefined
  /** Past this many buffered items `overflowed` turns true, so the host can refetch page one and `prune`. Default 500. */
  max?: number
}

export interface SourceWatch<T> {
  /** Items received for the current stream, newest arrival first, one per identity. */
  items: T[]
  /** Identities the stream reported deleted. */
  deleted: ReadonlySet<string>
  status: SourceWatchStatus
  error: Error | null
  /** The buffer passed `max`. */
  overflowed: boolean
  /** Drop buffered items the host no longer needs (already in its pages). */
  prune: (drop: (item: T) => boolean) => void
}

const BASE_DELAY_MS = 1_000
const MAX_DELAY_MS = 30_000
const MAX_ERROR_ATTEMPTS = 8
const CLEAN_RECONNECT_MS = 500
const MIN_HEALTHY_STREAM_MS = 2_000

interface Buffer<T> {
  items: T[]
  deleted: ReadonlySet<string>
}

const EMPTY: Buffer<never> = { items: [], deleted: new Set() }

/**
 * A Kubernetes-style watch (newline-delimited JSON) kept open while
 * `enabled`, the same way the activity feed keeps its own: a 2xx counts as
 * connected; a proxy's clean idle close reconnects quietly and resumes from
 * the last resourceVersion; real errors back off exponentially up to eight
 * attempts; 401/403 stops at `unavailable`; a resourceVersion the server
 * rejects is dropped; the stream closes while the tab is hidden and reopens
 * when it is shown, with a page-one fetch to cover the gap.
 */
export function useSourceWatch<T extends { metadata?: { resourceVersion?: string } }>(options: UseSourceWatchOptions<T>): SourceWatch<T> {
  const { enabled, streamKey, max = 500 } = options
  const optionsRef = useLatestRef(options)
  const [buffer, setBuffer] = useState<Buffer<T>>(EMPTY)
  // Status and error belong to one run (enabled + key); a new run starts afresh.
  const runKey = `${enabled}:${streamKey}`
  const [run, setRun] = useState<{ key: string, status: SourceWatchStatus, error: Error | null }>(
    () => ({ key: runKey, status: enabled ? 'connecting' : 'off', error: null }),
  )
  if (run.key !== runKey)
    setRun({ key: runKey, status: enabled ? 'connecting' : 'off', error: null })

  // A new query empties the buffer; pausing keeps it, so streamed rows stay on screen.
  const [bufferKey, setBufferKey] = useState(streamKey)
  if (bufferKey !== streamKey) {
    setBufferKey(streamKey)
    setBuffer(EMPTY)
  }

  useEffect(() => {
    if (!enabled)
      return
    const key = `${enabled}:${streamKey}`
    const update = (patch: { status?: SourceWatchStatus, error?: Error | null }) =>
      setRun(prev => (prev.key === key ? { ...prev, ...patch } : prev))
    const controller = new AbortController()
    let errorAttempts = 0
    let resourceVersion: string | undefined
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let connection: AbortController | undefined
    let paused = false
    let gapFillOnOpen = true
    let current: SourceWatchStatus = 'connecting'
    const set = (next: SourceWatchStatus, err?: Error | null) => {
      current = next
      update(err === undefined ? { status: next } : { status: next, error: err })
    }

    const add = (items: T[]) => {
      const { accept, identity } = optionsRef.current
      const kept = items.filter(item => identity(item) && accept(item))
      if (kept.length === 0)
        return
      setBuffer((prev) => {
        const ids = new Set(kept.map(identity))
        return { ...prev, items: [...kept, ...prev.items.filter(item => !ids.has(identity(item)))] }
      })
    }
    const remove = (item: T) => {
      const id = optionsRef.current.identity(item)
      if (id)
        setBuffer(prev => ({ ...prev, deleted: new Set(prev.deleted).add(id) }))
    }

    const gapFill = () => {
      const fetchLatest = optionsRef.current.fetchLatest
      if (!fetchLatest)
        return
      fetchLatest(controller.signal).then(
        (items) => {
          if (!controller.signal.aborted)
            add(items)
        },
        () => {
          // Best effort: the next reconnect or refresh catches up.
        },
      )
    }

    function start() {
      clearTimeout(retryTimer)
      retryTimer = undefined
      connection?.abort()
      connection = new AbortController()
      void connect(connection.signal)
    }

    function backoff() {
      errorAttempts += 1
      gapFillOnOpen = true
      if (errorAttempts > MAX_ERROR_ATTEMPTS) {
        set('error')
        return
      }
      set('reconnecting')
      retryTimer = setTimeout(start, Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (errorAttempts - 1)))
    }

    async function connect(stream: AbortSignal) {
      let openedAt = 0
      const opened = () => {
        if (openedAt || stream.aborted)
          return
        openedAt = Date.now()
        set('live', null)
        if (gapFillOnOpen) {
          gapFillOnOpen = false
          gapFill()
        }
      }
      try {
        const events = optionsRef.current.watch({ resourceVersion, onOpen: opened }, { signal: stream })
        for await (const event of events) {
          if (stream.aborted)
            return
          opened()
          if (event.type === 'ERROR') {
            const status = event.object as unknown as { message?: string, code?: number }
            throw Object.assign(new Error(status?.message ?? 'Watch error'), { status: status?.code })
          }
          const rv = event.object?.metadata?.resourceVersion
          if (rv)
            resourceVersion = rv
          if (event.type === 'BOOKMARK')
            continue
          if (event.type === 'DELETED')
            remove(event.object)
          else
            add([event.object])
        }
        if (stream.aborted)
          return
        if (openedAt && Date.now() - openedAt >= MIN_HEALTHY_STREAM_MS) {
          errorAttempts = 0
          retryTimer = setTimeout(start, CLEAN_RECONNECT_MS)
        }
        else {
          backoff()
        }
      }
      catch (err) {
        if (stream.aborted)
          return
        const failure = err instanceof Error ? err : new Error(String(err))
        if (isActivityForbidden(failure)) {
          set('unavailable', failure)
          return
        }
        update({ error: failure })
        const code = activityErrorStatus(failure)
        if (resourceVersion && code !== undefined && code >= 400 && code < 500)
          resourceVersion = undefined
        if (openedAt && Date.now() - openedAt >= MIN_HEALTHY_STREAM_MS)
          errorAttempts = 0
        backoff()
      }
    }

    const hidden = () => typeof document !== 'undefined' && document.hidden
    const retryAfterError = () => {
      if (paused || current !== 'error')
        return
      errorAttempts = 0
      gapFillOnOpen = true
      set('reconnecting')
      start()
    }
    const onVisibility = () => {
      if (hidden()) {
        if (paused || current === 'unavailable')
          return
        paused = true
        clearTimeout(retryTimer)
        retryTimer = undefined
        connection?.abort()
        connection = undefined
        return
      }
      if (!paused) {
        retryAfterError()
        return
      }
      paused = false
      gapFillOnOpen = true
      if (current === 'error') {
        errorAttempts = 0
        set('reconnecting')
      }
      start()
    }

    const hasDocument = typeof document !== 'undefined'
    const hasWindow = typeof window !== 'undefined'
    if (hasDocument)
      document.addEventListener('visibilitychange', onVisibility)
    if (hasWindow)
      window.addEventListener('online', retryAfterError)
    if (hidden())
      paused = true
    else
      start()
    return () => {
      controller.abort()
      connection?.abort()
      clearTimeout(retryTimer)
      if (hasDocument)
        document.removeEventListener('visibilitychange', onVisibility)
      if (hasWindow)
        window.removeEventListener('online', retryAfterError)
    }
  }, [enabled, streamKey, optionsRef])

  const prune = useCallback((drop: (item: T) => boolean) => {
    setBuffer((prev) => {
      const items = prev.items.filter(item => !drop(item))
      return items.length === prev.items.length ? prev : { ...prev, items }
    })
  }, [])

  return {
    items: buffer.items,
    deleted: buffer.deleted,
    status: run.key === runKey ? run.status : (enabled ? 'connecting' : 'off'),
    error: run.key === runKey ? run.error : null,
    overflowed: buffer.items.length > max,
    prune,
  }
}
