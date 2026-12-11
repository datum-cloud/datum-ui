'use client'

import type { LogEntry } from '../../types'
import { useState } from 'react'

/**
 * `toEntry` with a per-record cache: a record that is still loaded after a
 * new page or a live arrival keeps the same `LogEntry` object, so it isn't
 * converted again and the table's rows for it don't re-render.
 */
export function useEntryCache<T extends object>(toEntry: (record: T) => LogEntry<T>): (record: T) => LogEntry<T> {
  const [convert] = useState(() => {
    const cache = new WeakMap<T, LogEntry<T>>()
    return (record: T) => {
      let entry = cache.get(record)
      if (!entry) {
        entry = toEntry(record)
        cache.set(record, entry)
      }
      return entry
    }
  })
  return convert
}
