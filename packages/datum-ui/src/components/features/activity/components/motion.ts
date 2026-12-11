/**
 * Web Animations for one-off, mount-time motion (a live arrival, a revealed
 * row, the live dot) that CSS transitions can't express without extra state.
 * Ease-out, transform and opacity only, and no movement under
 * prefers-reduced-motion (fades are kept, as `styles/motion.css` does).
 */
import type { Transition } from 'motion/react'
import { DURATION, EASE } from '../../../../utils/motion'

/**
 * The inline detail growing open and shrinking closed: 200ms ease-out on
 * height and opacity. Under reduced motion the height snaps and only a quick
 * fade remains.
 */
export function inlineDetailTransition(reduceMotion: boolean): Transition {
  return reduceMotion
    ? { height: { duration: 0 }, opacity: { duration: DURATION.fast, ease: EASE.out } }
    : { duration: DURATION.drawerOut, ease: EASE.out }
}

/** Mirrors `--ease-out`. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return !!el && typeof (el as HTMLElement).animate === 'function'
}

/**
 * A live arrival: fade in with a 4px drop (fade only when reduced), staggered
 * by 40ms for the first three of a batch.
 */
export function enterLiveItem(el: HTMLElement | null, index = 0): void {
  if (!canAnimate(el))
    return
  const delay = Math.min(index, 2) * 40
  el.animate(
    prefersReducedMotion()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'translateY(0)' }],
    { duration: 200, easing: EASE_OUT, delay, fill: 'backwards' },
  )
}

/** A tint that fades out over a new row, so the eye finds it (opacity only). */
export function fadeOutHighlight(el: HTMLElement | null, index = 0): void {
  if (!canAnimate(el))
    return
  el.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 1200,
    easing: EASE_OUT,
    delay: Math.min(index, 2) * 40,
    fill: 'forwards',
  })
}

/** Plain opacity fade-in (revealed similar rows). */
export function fadeIn(el: HTMLElement | null, duration = 120): void {
  if (!canAnimate(el))
    return
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: EASE_OUT })
}

/** One brief pulse of the live dot when items arrive. */
export function pulse(el: HTMLElement | null): void {
  if (!canAnimate(el) || prefersReducedMotion())
    return
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.8)' }, { transform: 'scale(1)' }], {
    duration: 240,
    easing: EASE_OUT,
  })
}

/**
 * The slow, quiet ring around a live dot (transform and opacity on a ring
 * element). Returns a cancel function; does nothing when reduced.
 */
export function ringLoop(el: HTMLElement | null): () => void {
  if (!canAnimate(el) || prefersReducedMotion())
    return () => {}
  const animation = el.animate(
    [{ opacity: 0.5, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(2.6)' }],
    { duration: 2400, iterations: Infinity, easing: EASE_OUT },
  )
  return () => animation.cancel()
}
