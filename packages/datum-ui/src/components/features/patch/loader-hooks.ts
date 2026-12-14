// Hooks shared by the loaders and the assistant avatar; kept apart from the
// components so those files stay fast-refresh friendly.

import { useReducedMotionConfig } from 'motion/react'
import { useSyncExternalStore } from 'react'

const noopSubscribe = () => () => {}

/**
 * `false` on the server and while hydrating, `true` after. The server cannot
 * know the reduced-motion preference, so it and hydration render the static
 * rest frame; the client swaps in the animation once hydrated. Client-only
 * mounts read `true` straight away.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false)
}

/** True when loaders animate: hydrated, and no reduced-motion preference or config. */
export function useLoaderAnimates(): boolean {
  // The config hook also honours a surrounding <MotionConfig reducedMotion>.
  const prefersReduced = useReducedMotionConfig() === true
  return useHydrated() && !prefersReduced
}
