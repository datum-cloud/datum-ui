// Pure maths for driving a Patch loader with Reanimated: one clock per
// loader, sampled per part on the UI thread. All functions are worklets so
// they run in `useAnimatedProps`; kept apart from the components so they are
// testable on their own.

import type { PatchEase, PatchKeyframe, PatchMotionProp, PatchMotionTrack } from '@datum-cloud/datum-ui-assistant-core'

/** react-native-svg's column-major affine matrix: `[a, b, c, d, e, f]`. */
export type PatchMatrix = [number, number, number, number, number, number]

export type PatchMotionValues = Readonly<Record<PatchMotionProp, number>>

/** Bisection steps when solving a timing curve for x; 2^-32 is far below a frame. */
const SOLVE_STEPS = 32

/** Timing-function x must stay in [0, 1]; phase splits of extreme curves can overshoot. */
export function clampEase([x1, y1, x2, y2]: PatchEase): [number, number, number, number] {
  'worklet'
  const clamp = (x: number): number => Math.min(1, Math.max(0, x))
  return [clamp(x1), y1, clamp(x2), y2]
}

/** Output progress of the CSS `cubic-bezier(ease)` timing function at input progress `x`. */
export function easeAt(ease: PatchEase, x: number): number {
  'worklet'
  if (x <= 0 || x >= 1)
    return x <= 0 ? 0 : 1
  const [x1, y1, x2, y2] = clampEase(ease)
  const bez = (a: number, b: number, s: number): number => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
  // x(s) is monotonic once x1 and x2 are in [0, 1], so bisection is safe.
  let lo = 0
  let hi = 1
  for (let i = 0; i < SOLVE_STEPS; i++) {
    const mid = (lo + hi) / 2
    if (bez(x1, x2, mid) < x)
      lo = mid
    else
      hi = mid
  }
  return bez(y1, y2, (lo + hi) / 2)
}

/**
 * The value of a 0..1 keyframe list at `phase` (0..1). A pair of keys with
 * the same `t` is a jump: from that exact phase on, the later key applies.
 */
export function sampleKeys(keys: readonly PatchKeyframe[], phase: number): number {
  'worklet'
  for (let i = 0; i < keys.length - 1; i++) {
    const from = keys[i]!
    const to = keys[i + 1]!
    if (phase < to.t) {
      const x = (phase - from.t) / (to.t - from.t)
      const progress = from.ease === null ? x : easeAt(from.ease, x)
      return from.v + (to.v - from.v) * progress
    }
  }
  return keys[keys.length - 1]!.v
}

/**
 * Where a track is in its cycle after `elapsedMs` on the loader's clock:
 * `((elapsed - delay) mod duration) / duration`. A negative delay starts the
 * cycle part-way through, as in the source CSS; before a positive delay has
 * passed the track holds its first frame.
 */
export function trackPhase(track: PatchMotionTrack, elapsedMs: number): number {
  'worklet'
  const time = elapsedMs / 1000 - track.delay
  if (time <= 0 && track.delay > 0)
    return 0
  return (((time % track.duration) + track.duration) % track.duration) / track.duration
}

/** Every prop of `track` at `phase`; identity for props the track doesn't animate. */
export function sampleTrack(track: PatchMotionTrack, phase: number): PatchMotionValues {
  'worklet'
  const at = (keys: readonly PatchKeyframe[] | undefined, identity: number): number =>
    keys === undefined ? identity : sampleKeys(keys, phase)
  return {
    translateX: at(track.props.translateX, 0),
    translateY: at(track.props.translateY, 0),
    rotate: at(track.props.rotate, 0),
    scaleX: at(track.props.scaleX, 1),
    scaleY: at(track.props.scaleY, 1),
    opacity: at(track.props.opacity, 1),
  }
}

/**
 * The part transform about `pivot`, as react-native-svg's matrix:
 * `translate(p + t) · rotate(r) · scale(s) · translate(-p)`, which equals CSS
 * `transform-origin: p; transform: translate(t) rotate(r) scale(s)` in the
 * source. Built explicitly rather than with react-native-svg's `origin`
 * props, whose handling differs between platforms and animated updates.
 */
export function pivotMatrix(v: PatchMotionValues, pivot: readonly [number, number]): PatchMatrix {
  'worklet'
  const rad = (v.rotate * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const a = cos * v.scaleX
  const b = sin * v.scaleX
  const c = -sin * v.scaleY
  const d = cos * v.scaleY
  const [px, py] = pivot
  return [a, b, c, d, px + v.translateX - (a * px + c * py), py + v.translateY - (b * px + d * py)]
}
