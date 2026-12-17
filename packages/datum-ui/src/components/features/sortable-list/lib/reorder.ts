import type { UniqueIdentifier } from '@dnd-kit/core'

/**
 * The move a drop makes: the dragged item's index and where it lands.
 * `null` when nothing moves (dropped on itself, or outside the list).
 */
export function dropMove(
  ids: readonly UniqueIdentifier[],
  activeId: UniqueIdentifier,
  overId: UniqueIdentifier | null | undefined,
): { from: number, to: number } | null {
  if (overId == null || activeId === overId)
    return null
  const from = ids.indexOf(activeId)
  const to = ids.indexOf(overId)
  return from === -1 || to === -1 ? null : { from, to }
}

/** Returns a copy of `items` with the item at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  const [moved] = next.splice(from, 1)
  if (moved === undefined)
    return next
  next.splice(to, 0, moved)
  return next
}
