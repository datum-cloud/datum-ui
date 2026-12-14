import type { PatchEase, PatchKeyframe, PatchMotionProp, PatchMotionTrack } from '../src/patch-types'
import { describe, expect, it } from 'vitest'
import { keyframeArrays, restValues, shiftTrackPhase, trackIdFor } from '../src/patch'
import { patchLoaderSleeping } from '../src/patch.gen'

const EASE: PatchEase = [0.42, 0, 0.58, 1]

function track(props: PatchMotionTrack['props'], delay = 0, duration = 3.6): PatchMotionTrack {
  return { pivot: [10, 20], duration, delay, props }
}

/** Independent cubic-bezier timing function: progress at x (bisection on x). */
function bezier([x1, y1, x2, y2]: PatchEase, x: number): number {
  const at = (a: number, b: number, s: number): number =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
  let lo = 0
  let hi = 1
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (at(x1, x2, mid) < x) {
      lo = mid
    }
    else {
      hi = mid
    }
  }
  return at(y1, y2, (lo + hi) / 2)
}

/** Value of a keyframe list at normalised time t (last key wins on ties). */
function sample(keys: readonly PatchKeyframe[], t: number): number {
  for (let i = keys.length - 2; i >= 0; i--) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t >= a.t && t <= b.t && b.t > a.t) {
      const u = (t - a.t) / (b.t - a.t)
      return a.v + (b.v - a.v) * bezier(a.ease ?? [0, 0, 1, 1], u)
    }
  }
  return keys[keys.length - 1].v
}

describe('trackIdFor', () => {
  it('maps split parts to their track', () => {
    expect(trackIdFor('armL-2')).toBe('armL')
    expect(trackIdFor('face')).toBe('face')
  })
})

describe('restValues', () => {
  it('returns each prop at t = 0 with identity defaults', () => {
    const rest = restValues(track({
      translateY: [{ t: 0, v: 8, ease: EASE }, { t: 1, v: -22, ease: null }],
    }))
    expect(rest).toEqual({ translateX: 0, translateY: 8, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 })
  })
})

describe('shiftTrackPhase', () => {
  it('starts a negative-delay track at phase -delay / duration', () => {
    const original = track({
      translateX: [{ t: 0, v: 0, ease: null }, { t: 1 / 3, v: 5, ease: null }, { t: 1, v: 0, ease: null }],
      translateY: [{ t: 0, v: 0, ease: null }, { t: 1, v: 3, ease: null }],
    }, -1.2)
    const shifted = shiftTrackPhase(original)
    expect(shifted.delay).toBe(0)
    expect(shifted.duration).toBe(3.6)
    expect(shifted.pivot).toEqual([10, 20])
    expect(restValues(shifted).translateX).toBeCloseTo(5)
    expect(restValues(shifted).translateY).toBeCloseTo(1)
  })

  it('keeps every eased curve: shifted(s) equals original((s + phase) mod 1)', () => {
    const z2 = patchLoaderSleeping.tracks.z2
    expect(z2.delay).toBe(-1.2)
    const shifted = shiftTrackPhase(z2)
    expect(shifted.delay).toBe(0)
    const phase = 1 / 3
    for (const [prop, keys] of Object.entries(z2.props) as [PatchMotionProp, PatchKeyframe[]][]) {
      const next = shifted.props[prop]!
      expect(next[0].t, prop).toBe(0)
      expect(next[next.length - 1].t, prop).toBe(1)
      expect(next[0].v, prop).toBeCloseTo(sample(keys, phase), 6)
      for (let i = 1; i < 40; i++) {
        const s = i / 40
        const old = (s + phase) % 1
        if (Math.abs(old) < 1e-9 || Math.abs(old - 1) < 1e-9) {
          continue // the loop seam, where the value jumps
        }
        expect(sample(next, s), `${prop} at ${s}`).toBeCloseTo(sample(keys, old), 6)
      }
    }
  })

  it('returns a non-negative-delay track unchanged', () => {
    const original = track({ rotate: [{ t: 0, v: 0, ease: EASE }, { t: 0.5, v: 4, ease: EASE }, { t: 1, v: 0, ease: null }] })
    expect(shiftTrackPhase(original)).toEqual(original)
  })
})

describe('keyframeArrays', () => {
  const t = track({
    rotate: [{ t: 0, v: 0, ease: EASE }, { t: 0.5, v: 4, ease: null }, { t: 1, v: 0, ease: null }],
  })

  it('returns parallel arrays with linear for null eases', () => {
    const arrays = keyframeArrays(t, 'rotate')!
    expect(arrays.values).toEqual([0, 4, 0])
    expect(arrays.times).toHaveLength(arrays.values.length)
    expect(arrays.times[0]).toBe(0)
    expect(arrays.times[arrays.times.length - 1]).toBe(1)
    expect(arrays.eases).toHaveLength(arrays.values.length - 1)
    expect(arrays.eases).toEqual([EASE, [0, 0, 1, 1]])
  })

  it('returns null for a prop the track does not animate', () => {
    expect(keyframeArrays(t, 'opacity')).toBeNull()
  })
})
