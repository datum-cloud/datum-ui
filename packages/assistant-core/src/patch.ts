// Pure helpers for driving Patch loader motion. Platform-free: the web
// (motion/react) and native (Reanimated) renderers both build on these.

import type { PatchEase, PatchKeyframe, PatchMotionProp, PatchMotionTrack } from './patch-types'

const LINEAR: PatchEase = [0, 0, 1, 1]
const PROPS: readonly PatchMotionProp[] = ['translateX', 'translateY', 'rotate', 'scaleX', 'scaleY', 'opacity']
const IDENTITY: Readonly<Record<PatchMotionProp, number>> = {
  translateX: 0,
  translateY: 0,
  rotate: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
}
const EPSILON = 1e-9

/** Track id for a part id: z-order splits share a track (`'armL-2'` -> `'armL'`). */
export function trackIdFor(nodeId: string): string {
  return nodeId.replace(/-2$/, '')
}

/** Each prop's value at `t = 0` (the rest frame), identity for props the track doesn't animate. */
export function restValues(track: PatchMotionTrack): Readonly<Record<PatchMotionProp, number>> {
  const rest = { ...IDENTITY }
  for (const prop of PROPS) {
    const first = track.props[prop]?.[0]
    if (first !== undefined) {
      rest[prop] = first.v
    }
  }
  return rest
}

/** Parallel arrays for keyframe animation APIs; `null` when the track doesn't animate `prop`. */
export function keyframeArrays(
  track: PatchMotionTrack,
  prop: PatchMotionProp,
): { values: number[], times: number[], eases: PatchEase[] } | null {
  const keys = track.props[prop]
  if (keys === undefined) {
    return null
  }
  return {
    values: keys.map(k => k.v),
    times: keys.map(k => k.t),
    eases: keys.slice(0, -1).map(k => k.ease ?? LINEAR),
  }
}

/**
 * An equivalent track with `delay >= 0`. A negative delay `d` starts the
 * cycle at phase `-d / duration`, so the keyframes are rotated to begin
 * there. Segments cut at the phase keep their exact curve (the cubic-bezier
 * is subdivided), and a value jump at the loop seam stays a jump.
 */
export function shiftTrackPhase(track: PatchMotionTrack): PatchMotionTrack {
  if (track.delay >= 0) {
    return track
  }
  const phase = (((-track.delay / track.duration) % 1) + 1) % 1
  if (phase < EPSILON) {
    return { ...track, delay: 0 }
  }
  const props: Partial<Record<PatchMotionProp, readonly PatchKeyframe[]>> = {}
  for (const prop of PROPS) {
    const keys = track.props[prop]
    if (keys !== undefined) {
      props[prop] = rotateKeys(keys, phase)
    }
  }
  return { ...track, delay: 0, props }
}

/** Rotate a 0..1 keyframe list so that `phase` becomes `t = 0`. */
function rotateKeys(keys: readonly PatchKeyframe[], phase: number): PatchKeyframe[] {
  const at = (t: number): number => Math.max(0, Math.min(1, t))
  const { head, before, after } = cutAt(keys, phase)
  const out: PatchKeyframe[] = [head, ...after.map(k => ({ ...k, t: at(k.t - phase) }))]
  // The old end (t = 1) and old start (t = 0) meet at the seam. Keep a single
  // key when they agree; otherwise keep both so the value jumps there.
  const [seamStart, ...rest] = before
  const last = out[out.length - 1]
  if (seamStart !== undefined && last !== undefined) {
    const seam = { ...seamStart, t: at(1 - phase) }
    if (Math.abs(last.v - seamStart.v) < EPSILON) {
      out[out.length - 1] = seam
    }
    else {
      out.push(seam)
    }
  }
  out.push(...rest.map(k => ({ ...k, t: at(k.t + 1 - phase) })))
  out.push({ t: 1, v: head.v, ease: null })
  return out
}

/**
 * Cut a keyframe list at `phase`: the key that starts the new cycle (at
 * `t = 0`), the keys before the cut (the last one eased up to the cut) and
 * the keys after it.
 */
function cutAt(
  keys: readonly PatchKeyframe[],
  phase: number,
): { head: PatchKeyframe, before: PatchKeyframe[], after: PatchKeyframe[] } {
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!
    const b = keys[i + 1]!
    if (Math.abs(b.t - phase) < EPSILON) {
      return { head: { ...b, t: 0 }, before: keys.slice(0, i + 1), after: keys.slice(i + 2) }
    }
    if (a.t < phase && phase < b.t) {
      const [left, right, progress] = splitEase(a.ease ?? LINEAR, (phase - a.t) / (b.t - a.t))
      const linear = a.ease === null
      return {
        head: { t: 0, v: a.v + (b.v - a.v) * progress, ease: linear ? null : right },
        before: [...keys.slice(0, i), { ...a, ease: linear ? null : left }],
        after: keys.slice(i + 1),
      }
    }
  }
  throw new Error(`patch: keyframes must span t = 0..1 to shift by phase ${phase}`)
}

type Point = readonly [number, number]

const mix = (p: Point, q: Point, s: number): Point => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]

/**
 * Split the timing function `ease` at input progress `x`. Returns the two
 * halves renormalised to the unit square, and the output progress at `x`.
 * A half that doesn't change the output is flat, so its easing is moot.
 */
function splitEase([x1, y1, x2, y2]: PatchEase, x: number): [PatchEase, PatchEase, number] {
  const s = solveCurveX(x1, x2, x)
  // de Casteljau on (0,0) (x1,y1) (x2,y2) (1,1)
  const p0: Point = [0, 0]
  const p1: Point = [x1, y1]
  const p2: Point = [x2, y2]
  const p3: Point = [1, 1]
  const p01 = mix(p0, p1, s)
  const p12 = mix(p1, p2, s)
  const p23 = mix(p2, p3, s)
  const p012 = mix(p01, p12, s)
  const p123 = mix(p12, p23, s)
  const [mx, my] = mix(p012, p123, s)
  const fromStart = (p: Point): Point => [p[0] / mx, p[1] / my]
  const toEnd = (p: Point): Point => [(p[0] - mx) / (1 - mx), (p[1] - my) / (1 - my)]
  const left: PatchEase = my === 0 ? LINEAR : [...fromStart(p01), ...fromStart(p012)]
  const right: PatchEase = my === 1 ? LINEAR : [...toEnd(p123), ...toEnd(p23)]
  return [left, right, my]
}

/** Bezier parameter whose x equals `x` (x is monotonic for timing functions). */
function solveCurveX(x1: number, x2: number, x: number): number {
  const curve = (s: number): number => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s ** 2 * (1 - s) + s ** 3
  let lo = 0
  let hi = 1
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2
    if (curve(mid) < x) {
      lo = mid
    }
    else {
      hi = mid
    }
  }
  return (lo + hi) / 2
}
