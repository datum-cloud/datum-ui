import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useControllableState } from '../../../base/hooks'

describe('useControllableState', () => {
  it('uncontrolled: owns state and notifies', () => {
    const onChange = vi.fn()
    const { result } = renderHook(() => useControllableState<number>(undefined, 0, onChange))
    act(() => result.current[1](5))
    expect(result.current[0]).toBe(5)
    expect(onChange).toHaveBeenCalledWith(5)
  })

  it('uncontrolled: supports updater functions', () => {
    const { result } = renderHook(() => useControllableState<number>(undefined, 1))
    act(() => result.current[1](prev => prev + 1))
    expect(result.current[0]).toBe(2)
  })

  it('controlled: reflects prop and does not self-update', () => {
    const onChange = vi.fn()
    const { result } = renderHook(() => useControllableState<number>(10, 0, onChange))
    act(() => result.current[1](99))
    expect(onChange).toHaveBeenCalledWith(99)
    expect(result.current[0]).toBe(10) // unchanged until parent updates the prop
  })

  it('composes updaters on the latest requested value before the parent re-renders', () => {
    const onChange = vi.fn()
    const { result } = renderHook(() => useControllableState<number[]>([], [], onChange))
    act(() => {
      result.current[1](prev => [...prev, 1])
      result.current[1](prev => [...prev, 2])
    })
    expect(onChange).toHaveBeenLastCalledWith([1, 2])
  })

  it('keeps a requested value while the parent re-renders with the old one (deferred update)', () => {
    const onChange = vi.fn()
    const initial: number[] = []
    const { result, rerender } = renderHook(({ value }) => useControllableState<number[]>(value, [], onChange), {
      initialProps: { value: initial },
    })
    act(() => result.current[1](prev => [...prev, 1]))
    // An urgent re-render with the old value before the transition commits.
    rerender({ value: initial })
    act(() => result.current[1](prev => [...prev, 2]))
    expect(onChange).toHaveBeenLastCalledWith([1, 2])
  })

  it('starts from the parent\'s value once it renders a new one', () => {
    const onChange = vi.fn()
    const { result, rerender } = renderHook(({ value }) => useControllableState<number[]>(value, [], onChange), {
      initialProps: { value: [] as number[] },
    })
    act(() => result.current[1](prev => [...prev, 1]))
    rerender({ value: [7] })
    act(() => result.current[1](prev => [...prev, 2]))
    expect(onChange).toHaveBeenLastCalledWith([7, 2])
  })

  it('keeps the setter stable across renders', () => {
    const { result, rerender } = renderHook(({ value }) => useControllableState<number>(value, 0), { initialProps: { value: 1 } })
    const first = result.current[1]
    rerender({ value: 2 })
    expect(result.current[1]).toBe(first)
  })
})
