/**
 * The live half of a feed's state, outside React so the watch loop, the
 * "N new" holding and the reveal can all write to it without stale closures.
 * `useActivityFeed` reads it with `useSyncExternalStore`.
 */
import type { Activity, ActivityLiveStatus } from '../types'
import { activityIdentity, activityTime, createAnnouncer } from './live'

/**
 * Streamed items kept beside the fetched pages before the feed re-anchors:
 * past this, `overflowed` asks the feed to refetch page 1 and `rebase` the
 * buffer onto it, so the newest rows come from a page with a continue token
 * and "Load more" carries on from them.
 */
export const MAX_STREAMED = 500
/**
 * Hard cap while a re-anchor is pending (or keeps failing). Evicting here
 * would leave a hole between the streamed rows and the fetched pages, so it
 * is well above MAX_STREAMED and only bounds memory.
 */
export const MAX_STREAMED_HARD = MAX_STREAMED * 2

export interface ActivityLiveSnapshot {
  status: ActivityLiveStatus
  error: Error | null
  /** Items received live (or by gap-fill) for the current query, newest arrival first. */
  streamed: Activity[]
  /** Ids the stream reported DELETED. */
  deleted: ReadonlySet<string>
  /** Arrivals held back while the reader is away from the top, in arrival order. */
  held: ReadonlySet<string>
  /** Ids that just appeared (arrived or revealed), with a stagger index. */
  fresh: ReadonlyMap<string, number>
  /** Increments on every batch of arrivals that would appear. */
  arrivals: number
  /** Latest polite live-region text. */
  announcement: string
  /** The buffer passed MAX_STREAMED: the feed should refetch page 1 and `rebase`. */
  overflowed: boolean
}

/** What a fresh first page covers, for `rebase`. */
export interface ActivityLiveRebaseContext {
  isFetched: (id: string) => boolean
  /** creationTimestamp (ms) of the oldest item on the page; -Infinity when empty. */
  oldestFetched: number
  /** The page is the last one. */
  complete: boolean
}

export interface ActivityLiveAddContext {
  /** Already in the fetched pages (not kept in the stream buffer). */
  isFetched: (id: string) => boolean
  /** creationTimestamp (ms) of the newest fetched item; -Infinity when none. */
  newestFetched: number
  /**
   * creationTimestamp (ms) of the oldest fetched item. Late items older than
   * this are left to paging. Default -Infinity (keep every late item).
   */
  oldestFetched?: number
  /** No more pages: every late item belongs in the list. Default false. */
  complete?: boolean
  /** Hold new arrivals instead of showing them. */
  hold: boolean
}

const EMPTY_SET: ReadonlySet<string> = new Set()
const EMPTY_MAP: ReadonlyMap<string, number> = new Map()

function initial(): ActivityLiveSnapshot {
  return {
    status: 'off',
    error: null,
    streamed: [],
    deleted: EMPTY_SET,
    held: EMPTY_SET,
    fresh: EMPTY_MAP,
    arrivals: 0,
    announcement: '',
    overflowed: false,
  }
}

export function createActivityLiveStore() {
  let snapshot = initial()
  const listeners = new Set<() => void>()
  const set = (patch: Partial<ActivityLiveSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    for (const listener of listeners)
      listener()
  }
  const announcer = createAnnouncer(announcement => set({ announcement }))

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,

    /** New query: forget streamed, deleted, held and fresh items. */
    reset(status: ActivityLiveStatus) {
      if (status === snapshot.status && snapshot.streamed.length === 0 && snapshot.deleted.size === 0
        && snapshot.held.size === 0 && snapshot.fresh.size === 0 && snapshot.error === null && !snapshot.overflowed) {
        return
      }
      set({ status, error: null, streamed: [], deleted: EMPTY_SET, held: EMPTY_SET, fresh: EMPTY_MAP, overflowed: false })
    },

    setStatus(status: ActivityLiveStatus, error?: Error | null) {
      const nextError = error === undefined ? snapshot.error : error
      if (status !== snapshot.status || nextError !== snapshot.error)
        set({ status, error: nextError })
    },

    /**
     * Keep new items (skipping known and already-fetched ones; past
     * MAX_STREAMED the snapshot is marked `overflowed`) and classify them by
     * where they'd land:
     * - newer than the top row: shown at once, or held behind "N new";
     * - older than the top row but inside the loaded window (newer than the
     *   oldest loaded row, or anywhere once there are no more pages): a late
     *   item (published or stored after the list ran), inserted in place at
     *   once, never held, since it doesn't move the rows above the reader;
     * - older than the loaded window: dropped; paging will bring it.
     * Leaves the snapshot untouched when nothing is new, so idle reconnects
     * and no-op gap-fills don't re-render the list.
     */
    add(items: readonly Activity[], context: ActivityLiveAddContext) {
      if (items.length === 0)
        return
      const known = new Set(snapshot.streamed.map(activityIdentity))
      const oldest = context.oldestFetched ?? -Infinity
      const kept: Activity[] = []
      const top: string[] = []
      const late: string[] = []
      for (const item of items) {
        const id = activityIdentity(item)
        if (!id || known.has(id) || context.isFetched(id))
          continue
        const t = activityTime(item)
        if (t >= context.newestFetched)
          top.push(id)
        else if (context.complete || t >= oldest)
          late.push(id)
        else
          continue
        known.add(id)
        kept.push(item)
      }
      if (kept.length === 0)
        return
      const next = [...kept, ...snapshot.streamed]
      const streamed = next.length > MAX_STREAMED_HARD ? next.slice(0, MAX_STREAMED_HARD) : next
      const held = context.hold && top.length ? new Set([...snapshot.held, ...top]) : snapshot.held
      const shown = context.hold ? late : [...top, ...late]
      set({
        streamed,
        held,
        ...(shown.length ? { fresh: new Map(shown.map((id, i) => [id, i])) } : {}),
        arrivals: snapshot.arrivals + 1,
        overflowed: streamed.length > MAX_STREAMED,
      })
      if (context.hold && top.length)
        announcer.announce(top.length, ' available above')
      if (shown.length)
        announcer.announce(shown.length)
    },

    /**
     * A fresh first page landed after `overflowed`: keep only streamed items
     * it doesn't cover (newer arrivals, and late items inside its window, or
     * all of them when it is the last page). Older ones are left to paging,
     * which now continues from this page. Held ids that no longer exist are
     * dropped.
     */
    rebase(context: ActivityLiveRebaseContext) {
      const streamed = snapshot.streamed.filter((item) => {
        const id = activityIdentity(item)
        return !!id && !context.isFetched(id) && (context.complete || activityTime(item) >= context.oldestFetched)
      })
      const kept = new Set(streamed.map(activityIdentity))
      const held = snapshot.held.size
        ? new Set([...snapshot.held].filter(id => kept.has(id) || context.isFetched(id)))
        : snapshot.held
      set({ streamed, held: held.size ? held : EMPTY_SET, overflowed: false })
    },

    /** The re-anchoring refetch failed: the next arrival past the cap asks again. */
    clearOverflow() {
      if (snapshot.overflowed)
        set({ overflowed: false })
    },

    remove(id: string) {
      if (!snapshot.deleted.has(id))
        set({ deleted: new Set(snapshot.deleted).add(id) })
    },

    /**
     * Show held items; returns the id of the newest by time, the one that
     * becomes the top row (arrival order isn't time order: a gap-fill adds a
     * whole page, newest first).
     */
    reveal(): string | undefined {
      const held = [...snapshot.held]
      if (held.length === 0)
        return undefined
      let top: string | undefined
      let topTime = -Infinity
      for (const item of snapshot.streamed) {
        const id = activityIdentity(item)
        if (id && snapshot.held.has(id) && (top === undefined || activityTime(item) > topTime)) {
          top = id
          topTime = activityTime(item)
        }
      }
      set({ held: EMPTY_SET, fresh: new Map(held.map((id, i) => [id, i])) })
      return top ?? held.at(-1)
    },

    clearFresh() {
      if (snapshot.fresh.size)
        set({ fresh: EMPTY_MAP })
    },

    dispose() {
      announcer.dispose()
    },
  }
}

export type ActivityLiveStore = ReturnType<typeof createActivityLiveStore>
