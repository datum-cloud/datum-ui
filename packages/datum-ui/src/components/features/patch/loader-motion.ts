// Pure mapping from a Patch loader track to motion/react props (animated)
// or static SVG attributes (reduced motion). Kept apart from the components
// so they stay fast-refresh friendly and the maths is testable on its own.

import type { PatchEase, PatchMotionProp, PatchMotionTrack } from '@datum-cloud/datum-ui-assistant-core'
import { keyframeArrays, restValues, shiftTrackPhase } from '@datum-cloud/datum-ui-assistant-core'

type MotionKey = 'x' | 'y' | 'rotate' | 'scaleX' | 'scaleY' | 'opacity'
type TransformValue = string | number | undefined

const MOTION_KEYS: Readonly<Record<PatchMotionProp, MotionKey>> = {
  translateX: 'x',
  translateY: 'y',
  rotate: 'rotate',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  opacity: 'opacity',
}

/** Gap given to a zero-length segment; far below a frame at any duration. */
const SAME_T_GAP = 1e-6

/**
 * `shiftTrackPhase` keeps a value jump as two keys with the same `t`. Motion
 * wants increasing `times`, so the later key of a same-`t` pair moves
 * `SAME_T_GAP` later (or the earlier one earlier at `t = 1`): the jump stays
 * an effectively instant segment and no segment has zero length.
 */
export function strictTimes(times: readonly number[]): number[] {
  const out = [...times]
  for (let i = 1; i < out.length; i++)
    out[i] = Math.max(out[i]!, out[i - 1]! + SAME_T_GAP)
  for (let i = out.length - 1; i >= 0; i--)
    out[i] = Math.min(out[i]!, i === out.length - 1 ? 1 : out[i + 1]! - SAME_T_GAP)
  return out
}

/** Timing-function x must stay in [0, 1]; phase splits of extreme curves can overshoot. */
export function clampEase([x1, y1, x2, y2]: PatchEase): [number, number, number, number] {
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  return [clamp(x1), y1, clamp(x2), y2]
}

/** CSS transform in the source order: translate, rotate, scale (about the origin). */
function sourceOrder({ x, y, rotate, scaleX, scaleY }: Record<string, TransformValue>): string {
  return `translate(${x ?? '0px'}, ${y ?? '0px'}) rotate(${rotate ?? '0deg'}) scale(${scaleX ?? 1}, ${scaleY ?? 1})`
}

export interface LoaderMotion {
  /** The first keyframe of each animated value, so the first paint matches the loop. */
  initial: Partial<Record<MotionKey, number>>
  animate: Partial<Record<MotionKey, number[]>>
  transition: Partial<Record<MotionKey, {
    duration: number
    delay: number
    times: number[]
    ease: [number, number, number, number][]
    repeat: number
  }>>
  /**
   * The pivot as motion origin values, in view-box space. motion builds an
   * SVG element's `transform-origin` from `originX`/`originY` (it would
   * otherwise force `50% 50%`) and keeps a `transformBox` passed in `style`
   * (it would otherwise force `fill-box`). Together they match the source
   * CSS `transform-origin: <x>px <y>px` on the SVG view box.
   */
  style: { originX: string, originY: string, transformBox: 'view-box' }
  transformTemplate: typeof sourceOrder
}

/** motion/react props for one track, phase-shifted so the loop starts mid-cycle like the source. */
export function loaderMotion(track: PatchMotionTrack): LoaderMotion {
  const shifted = shiftTrackPhase(track)
  const initial: LoaderMotion['initial'] = {}
  const animate: LoaderMotion['animate'] = {}
  const transition: LoaderMotion['transition'] = {}
  for (const [prop, key] of Object.entries(MOTION_KEYS) as [PatchMotionProp, MotionKey][]) {
    const keys = keyframeArrays(shifted, prop)
    if (keys === null)
      continue
    initial[key] = keys.values[0]
    animate[key] = keys.values
    transition[key] = {
      duration: shifted.duration,
      delay: shifted.delay,
      times: strictTimes(keys.times),
      ease: keys.eases.map(clampEase),
      repeat: Infinity,
    }
  }
  const [px, py] = track.pivot
  return {
    initial,
    animate,
    transition,
    style: { originX: `${px}px`, originY: `${py}px`, transformBox: 'view-box' },
    transformTemplate: sourceOrder,
  }
}

/** How long a settling loader takes to reach its rest frame. */
export const SETTLE_SECONDS = 0.2

/** Loader-only parts: the static poses leave them out, so a settling loader fades them. */
const LOADER_ONLY_PART = /^(?:shadow|dot[1-3]|z[1-3])$/

export interface SettleMotion {
  animate: Partial<Record<MotionKey, number>>
  transition: { duration: number, ease: 'easeOut' }
  style: LoaderMotion['style']
  transformTemplate: typeof sourceOrder
}

/**
 * motion/react props that ease one part from wherever its loop is to the rest
 * frame (`t = 0`), once. Parts the static pose leaves out fade to nothing, so
 * the hand-over to the pose shows no cut.
 */
export function settleMotion(track: PatchMotionTrack, trackId: string): SettleMotion {
  const rest = restValues(track)
  const animate: SettleMotion['animate'] = {}
  for (const [prop, key] of Object.entries(MOTION_KEYS) as [PatchMotionProp, MotionKey][]) {
    if (track.props[prop] !== undefined)
      animate[key] = rest[prop]
  }
  if (LOADER_ONLY_PART.test(trackId))
    animate.opacity = 0
  const { style, transformTemplate } = loaderMotion(track)
  return { animate, transition: { duration: SETTLE_SECONDS, ease: 'easeOut' }, style, transformTemplate }
}

/**
 * The rest frame (`t = 0`) as static SVG attributes:
 * `translate(p + t) rotate(r) scale(s) translate(-p)` equals CSS
 * `transform-origin: p; transform: translate(t) rotate(r) scale(s)`.
 */
export function restAttributes(track: PatchMotionTrack): { transform?: string, opacity?: number } {
  const { translateX: tx, translateY: ty, rotate, scaleX, scaleY, opacity } = restValues(track)
  const attrs: { transform?: string, opacity?: number } = {}
  if (track.props.opacity !== undefined)
    attrs.opacity = opacity
  const turns = rotate !== 0
  const scales = scaleX !== 1 || scaleY !== 1
  if (turns || scales) {
    const [px, py] = track.pivot
    attrs.transform = [
      `translate(${px + tx} ${py + ty})`,
      ...(turns ? [`rotate(${rotate})`] : []),
      ...(scales ? [`scale(${scaleX} ${scaleY})`] : []),
      `translate(${-px} ${-py})`,
    ].join(' ')
  }
  else if (tx !== 0 || ty !== 0) {
    attrs.transform = `translate(${tx} ${ty})`
  }
  return attrs
}
