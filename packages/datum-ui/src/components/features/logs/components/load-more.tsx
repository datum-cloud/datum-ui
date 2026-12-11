'use client'

import type { RefObject } from 'react'
import { RefreshCw } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Button } from '../../../base/button'
import { Icon } from '../../../icons/icon-wrapper'
import { useLogs } from '../hooks/use-logs'

/**
 * The table's footer when the host pages (`onLoadMore`): loads the next page
 * when it scrolls within 200px of view, with a button for keyboard and for
 * browsers without IntersectionObserver. After a failure it stops loading on
 * scroll and offers Retry. Once `hasMore` is false it reads "End of results".
 *
 * One request per arrival at the end: the footer is observed afresh each
 * time a page lands (or a request starts or fails), so it loads again only
 * if it is still in view with the new rows in place, never on a stale
 * reading from before they rendered.
 */
export function LogsLoadMore({ scrollerRef }: { scrollerRef: RefObject<HTMLElement | null> }) {
  const { onLoadMore, hasMore, isFetchingMore, loadMoreError, entries, labels } = useLogs()
  const ref = useRef<HTMLDivElement>(null)
  const stateRef = useRef({ hasMore, isFetchingMore, loadMoreError, onLoadMore })
  useLayoutEffect(() => {
    stateRef.current = { hasMore, isFetchingMore, loadMoreError, onLoadMore }
  })

  const failed = Boolean(loadMoreError)
  const active = !!onLoadMore && entries.length > 0 && hasMore && !failed

  useEffect(() => {
    const el = ref.current
    if (!active || isFetchingMore || !el || typeof IntersectionObserver === 'undefined')
      return
    // Until the host responds (a request starts, a page lands, or it fails,
    // each of which observes again), this observer asks at most once.
    let requested = false
    const observer = new IntersectionObserver((records) => {
      const visible = records.some(record => record.isIntersecting)
      const state = stateRef.current
      if (visible && !requested && state.hasMore && !state.isFetchingMore && !state.loadMoreError) {
        requested = true
        state.onLoadMore?.()
      }
    }, { root: scrollerRef.current, rootMargin: '200px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [active, isFetchingMore, entries.length, scrollerRef])

  if (!onLoadMore || entries.length === 0)
    return null

  if (failed) {
    return (
      <div
        ref={ref}
        role="alert"
        data-slot="logs-load-more-error"
        className="text-muted-foreground flex min-h-12 flex-wrap items-center justify-center gap-3 px-3 text-xs"
      >
        <span className="min-w-0">
          Couldn&apos;t load more.
          {' '}
          <code className="font-mono break-all">{loadMoreError}</code>
        </span>
        <Button type="secondary" theme="outline" size="small" loading={isFetchingMore} onClick={onLoadMore}>
          <Icon icon={RefreshCw} size={14} />
          Retry
        </Button>
      </div>
    )
  }

  if (!hasMore) {
    return (
      <p data-slot="logs-end" className="text-muted-foreground flex h-12 shrink-0 items-center justify-center text-xs">
        {labels.end}
      </p>
    )
  }

  // The same height as "End of results", so the end of the list doesn't
  // move when the last page lands.
  return (
    <div
      ref={ref}
      data-slot="logs-load-more"
      aria-busy={isFetchingMore || undefined}
      className="flex h-12 shrink-0 items-center justify-center"
    >
      <Button type="secondary" theme="borderless" size="small" loading={isFetchingMore} onClick={onLoadMore}>
        {isFetchingMore ? 'Loading more' : 'Load more'}
      </Button>
    </div>
  )
}
