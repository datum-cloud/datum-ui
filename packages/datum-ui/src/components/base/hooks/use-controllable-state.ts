import { useCallback, useLayoutEffect, useRef, useState } from 'react'

export type Updater<T> = T | ((prev: T) => T)

/**
 * Uncontrolled-by-default state with an optional controlled override.
 * When `controlled` is undefined the hook owns the value; otherwise the prop wins.
 * `onChange` always fires. Accepts TanStack-style updater functions.
 *
 * Updaters compose on the latest value *requested* through the setter until
 * the parent renders a different value. So two updates in a row (a debounced
 * search landing just after a filter click, say), or an update the parent
 * applies in a transition while it re-renders urgently with the old value,
 * don't lose the earlier change. The setter is stable.
 *
 * This is the shared foundation for the `(value?, defaultValue, onValueChange)`
 * controllable contract used across value-bearing components.
 */
export function useControllableState<T>(
  controlled: T | undefined,
  defaultValue: T,
  onChange?: (value: T) => void,
): readonly [T, (next: Updater<T>) => void] {
  const [internal, setInternal] = useState<T>(defaultValue)
  const isControlled = controlled !== undefined
  const value: T = isControlled ? controlled : internal

  // The last rendered value, and the last value asked for (with the rendered
  // value it was based on). Once the parent renders something else, the
  // rendered value wins again.
  const renderedRef = useRef(value)
  const requestedRef = useRef<{ from: T, value: T } | null>(null)
  const onChangeRef = useRef(onChange)
  useLayoutEffect(() => {
    renderedRef.current = value
    onChangeRef.current = onChange
  })

  const setValue = useCallback(
    (next: Updater<T>) => {
      const rendered = renderedRef.current
      const pending = requestedRef.current
      const base = pending && Object.is(pending.from, rendered) ? pending.value : rendered
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(base) : next
      requestedRef.current = { from: rendered, value: resolved }
      if (!isControlled)
        setInternal(resolved)
      onChangeRef.current?.(resolved)
    },
    [isControlled],
  )

  return [value, setValue] as const
}
