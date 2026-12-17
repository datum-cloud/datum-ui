import { describe, expect, it } from 'vitest'
import { dropMove, moveItem } from '../lib/reorder'

describe('dropMove', () => {
  const ids = ['compute', 'networking', 'ai']

  it('moves the dragged item to where it was dropped', () => {
    expect(dropMove(ids, 'ai', 'compute')).toEqual({ from: 2, to: 0 })
    expect(dropMove(ids, 'compute', 'networking')).toEqual({ from: 0, to: 1 })
  })

  it('does nothing when dropped on itself or outside the list', () => {
    expect(dropMove(ids, 'ai', 'ai')).toBeNull()
    expect(dropMove(ids, 'ai', null)).toBeNull()
    expect(dropMove(ids, 'ai', undefined)).toBeNull()
  })

  it('does nothing for an id the list does not hold', () => {
    expect(dropMove(ids, 'ai', 'storage')).toBeNull()
    expect(dropMove(ids, 'storage', 'ai')).toBeNull()
  })
})

describe('moveItem', () => {
  it('moves an item up or down without changing the input', () => {
    const list = ['compute', 'networking', 'ai'] as const
    expect(moveItem(list, 2, 0)).toEqual(['ai', 'compute', 'networking'])
    expect(moveItem(list, 0, 2)).toEqual(['networking', 'ai', 'compute'])
    expect(list).toEqual(['compute', 'networking', 'ai'])
  })

  it('returns a copy unchanged for an index out of range', () => {
    expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b'])
  })
})
