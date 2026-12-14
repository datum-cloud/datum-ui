import type { PatchKeyframe, PatchLoaderArt, PatchMotionTrack } from '@datum-cloud/datum-ui-assistant-core'
import type { FrameCallback } from 'react-native-reanimated'
import * as core from '@datum-cloud/datum-ui-assistant-core'
import {
  PATCH_LOADER_EXPORTS,
  PATCH_POSE_EXPORTS,
  patchHelpful,
  patchLoaderBlissful,
  patchLoaderCurious,
  patchLoaderSleeping,
  restValues,
  shiftTrackPhase,
} from '@datum-cloud/datum-ui-assistant-core'
import { screen } from '@testing-library/react-native'
import { useFrameCallback } from 'react-native-reanimated'
import * as native from '../../index'
import { clampEase, easeAt, pivotMatrix, sampleKeys, sampleTrack, trackPhase } from '../patch/loader-motion'
import { renderIn, SCHEMES } from './helpers'

const mockMotion = { reduced: false }

// The real hooks, wrapped so tests can see the frame callbacks registered and
// which tracks get sampled.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated')
  return {
    __esModule: true,
    ...actual,
    useReducedMotion: () => mockMotion.reduced,
    useFrameCallback: jest.fn(actual.useFrameCallback),
  }
})

jest.mock('../patch/loader-motion', () => {
  const actual = jest.requireActual('../patch/loader-motion')
  return { __esModule: true, ...actual, sampleTrack: jest.fn(actual.sampleTrack) }
})

const { PatchHelpful, PatchLoaderBlissful, PatchLoaderCurious, PatchLoaderSleeping, PatchSleeping } = native

interface Json {
  type: string
  props: Record<string, unknown>
  children: (Json | string)[] | null
}

const pascal = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

/** Every host node under `root`, depth first. */
function hostNodes(root: Json | Json[] | null): Json[] {
  if (root === null)
    return []
  if (Array.isArray(root))
    return root.flatMap(hostNodes)
  const children = (root.children ?? []).filter((c): c is Json => typeof c === 'object')
  return [root, ...children.flatMap(hostNodes)]
}

const tree = () => screen.toJSON() as Json | Json[] | null
const ofType = (type: string) => hostNodes(tree()).filter(n => n.type === type)

beforeEach(() => {
  mockMotion.reduced = false
  jest.mocked(useFrameCallback).mockClear()
  jest.mocked(sampleTrack).mockClear()
})

/** The frame callback objects registered since the last `beforeEach`. */
const frameCallbacks = (): FrameCallback[] => jest.mocked(useFrameCallback).mock.results.map(r => r.value as FrameCallback)

const ALL_LOADERS = PATCH_LOADER_EXPORTS.map(name => [name, core[name] as PatchLoaderArt] as const)

describe.each(SCHEMES)('patch poses (%s)', (scheme) => {
  it('sizes by height', async () => {
    await renderIn(scheme, <PatchHelpful size={64} testID="p" />)
    expect(screen.getByTestId('p', { includeHiddenElements: true }).props).toMatchObject({ height: 64, width: Math.round(64 * 255 / 307) })
    expect(patchHelpful.width / patchHelpful.height).toBe(255 / 307)
  })

  it('defaults to 64px tall', async () => {
    await renderIn(scheme, <PatchHelpful testID="p" />)
    expect(screen.getByTestId('p', { includeHiddenElements: true }).props).toMatchObject({ height: 64, width: Math.round(64 * 255 / 307) })
  })

  it('is hidden from accessibility', async () => {
    await renderIn(scheme, <PatchHelpful testID="p" />)
    expect(screen.getByTestId('p', { includeHiddenElements: true }).props).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    })
    expect(screen.queryByTestId('p')).toBeNull()
  })

  it('mask ids are unique per instance', async () => {
    const ui = (
      <>
        <PatchSleeping testID="a" />
        <PatchSleeping testID="b" />
      </>
    )
    await renderIn(scheme, ui)
    const masks = ofType('RNSVGMask')
    expect(masks).toHaveLength(2)
    const ids = masks.map(m => m.props.name as string)
    expect(ids[0]).not.toBe(ids[1])
    for (const id of ids)
      expect(id).toMatch(/^[\w-]+$/)
    // Each masked part references its own instance's mask, not the other's.
    for (const testID of ['a', 'b']) {
      const svg = hostNodes(tree()).find(n => n.props.testID === testID)!
      const nodes = hostNodes(svg)
      const own = nodes.find(n => n.type === 'RNSVGMask')!.props.name
      const refs = nodes.filter(n => n.type !== 'RNSVGMask' && typeof n.props.mask === 'string').map(n => n.props.mask)
      expect(refs.length).toBeGreaterThan(0)
      expect(refs.every(r => r === own)).toBe(true)
    }
  })

  it('does not emit part ids', async () => {
    await renderIn(scheme, <PatchLoaderSleeping />)
    const named = hostNodes(tree()).filter(n => typeof n.props.name === 'string')
    expect(named.every(n => n.type === 'RNSVGMask')).toBe(true)
  })
})

describe('patch exports', () => {
  it('exports a component for every pose and loader', () => {
    const exports = native as Record<string, unknown>
    for (const name of PATCH_POSE_EXPORTS)
      expect(typeof exports[`Patch${pascal(name.replace(/^patch/, ''))}`]).toBe('function')
    for (const name of PATCH_LOADER_EXPORTS)
      expect(typeof exports[`PatchLoader${name.replace(/^patchLoader/, '')}`]).toBe('function')
    expect(Object.keys(native).filter(k => k.startsWith('PatchLoader')).sort())
      .toEqual(['PatchLoaderBlissful', 'PatchLoaderCurious', 'PatchLoaderSleeping'])
    expect(Object.keys(native).filter(k => /^Patch.*Lite$/.test(k))).toEqual([])
  })

  it('keeps the renderers internal', () => {
    expect(Object.keys(native).filter(k => k.startsWith('Patch')).sort()).toHaveLength(22)
  })
})

describe.each(SCHEMES)('patch loaders (%s)', (scheme) => {
  it('loader announces as progress', async () => {
    await renderIn(scheme, <PatchLoaderCurious label="Thinking" testID="l" />)
    expect(screen.getByTestId('l').props).toMatchObject({ accessibilityRole: 'progressbar', accessibilityLabel: 'Thinking' })
  })

  it('labels "Loading" by default', async () => {
    await renderIn(scheme, <PatchLoaderCurious testID="l" />)
    expect(screen.getByTestId('l').props.accessibilityLabel).toBe('Loading')
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen()
  })

  it('defaults to 48px tall and draws the full art at any size', async () => {
    const ui = (
      <>
        <PatchLoaderCurious />
        <PatchLoaderCurious size={32} />
      </>
    )
    await renderIn(scheme, ui)
    const [standard, small] = ofType('RNSVGSvgView')
    expect(standard!.props).toMatchObject({ height: 48, width: Math.round(48 * 240 / 280) })
    expect(small!.props).toMatchObject({ height: 32, width: Math.round(32 * 240 / 280) })
  })

  it('drives every part from one frame callback', async () => {
    await renderIn(scheme, <PatchLoaderBlissful />)
    // Re-renders call the hook again; it is one loader, so one distinct callback object.
    expect(new Set(frameCallbacks())).toHaveProperty('size', 1)
    const sampled = new Set(jest.mocked(sampleTrack).mock.calls.map(([track]) => track))
    expect(sampled).toEqual(new Set(Object.values(patchLoaderBlissful.tracks)))
  })

  it('stops the frame callback on unmount', async () => {
    const { unmount } = await renderIn(scheme, <PatchLoaderCurious />)
    const [callback] = frameCallbacks()
    expect(callback!.callbackId).toBeGreaterThanOrEqual(0)
    await unmount()
    expect(callback!.callbackId).toBe(-1)
  })

  it('an animated opacity replaces the art\'s own, starting at the source phase', async () => {
    await renderIn(scheme, <PatchLoaderCurious />)
    const shadow = patchLoaderCurious.tracks.shadow!
    const [ellipse] = ofType('RNSVGEllipse')
    expect(ellipse!.props.opacity).toBeCloseTo(restValues(shiftTrackPhase(shadow)).opacity)
  })

  it('reduced motion renders the rest frame', async () => {
    mockMotion.reduced = true
    await renderIn(scheme, <PatchLoaderSleeping />)
    expect(useFrameCallback).not.toHaveBeenCalled()
    // z1-z3 start shrunk, offset and hidden; body and shadow start at identity.
    const moved = hostNodes(tree()).filter(n => Array.isArray(n.props.matrix) && !isIdentity(n.props.matrix as number[]))
    expect(moved).toHaveLength(3)
    for (const n of moved)
      expect(n.props.opacity).toBe(0)
    const z1 = pivotMatrix(restValues(patchLoaderSleeping.tracks.z1!), patchLoaderSleeping.tracks.z1!.pivot)
    expect(moved.map(n => n.props.matrix)).toContainEqual(z1)
  })

  it('reduced motion keeps rest opacity', async () => {
    mockMotion.reduced = true
    await renderIn(scheme, <PatchLoaderCurious />)
    expect(useFrameCallback).not.toHaveBeenCalled()
    const dots = ofType('RNSVGCircle').filter(n => n.props.opacity === 0.25)
    expect(dots).toHaveLength(3)
    expect(patchLoaderCurious.tracks.dot1!.props.opacity![0]!.v).toBe(0.25)
  })
})

function isIdentity(m: readonly number[]): boolean {
  return [1, 0, 0, 1, 0, 0].every((v, i) => Math.abs(m[i]! - v) < 1e-9)
}

describe('loader motion helpers', () => {
  it('pivotMatrix is translate · rotate · scale about the pivot', () => {
    const pivot = [10, 20] as const
    const m = pivotMatrix({ translateX: 3, translateY: -4, rotate: 90, scaleX: 2, scaleY: 0.5, opacity: 1 }, pivot)
    const apply = ([x, y]: readonly [number, number]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
    // The pivot only moves by the translation.
    expect(apply(pivot)[0]).toBeCloseTo(13)
    expect(apply(pivot)[1]).toBeCloseTo(16)
    // A point 1 right of the pivot: scaled x2, then turned 90deg (clockwise in SVG), then translated.
    expect(apply([11, 20])[0]).toBeCloseTo(13)
    expect(apply([11, 20])[1]).toBeCloseTo(18)
    expect(isIdentity(pivotMatrix({ translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }, pivot))).toBe(true)
  })

  it('samples the first key at phase 0 and each key at its time', () => {
    const keys = patchLoaderSleeping.tracks.z2!.props.opacity!
    expect(sampleKeys(keys, 0)).toBe(keys[0]!.v)
    for (const key of keys)
      expect(sampleKeys(keys, key.t)).toBeCloseTo(key.v)
  })

  it('interpolates linearly when ease is null, and along the curve otherwise', () => {
    const linear: PatchKeyframe[] = [{ t: 0, v: 0, ease: null }, { t: 0.5, v: 10, ease: null }, { t: 1, v: 0, ease: null }]
    expect(sampleKeys(linear, 0.125)).toBeCloseTo(2.5)
    expect(sampleKeys(linear, 0.75)).toBeCloseTo(5)
    // ease-in starts slow: below the straight line early in the segment.
    const easeIn: PatchKeyframe[] = [{ t: 0, v: 0, ease: [0.42, 0, 1, 1] }, { t: 1, v: 10, ease: null }]
    expect(sampleKeys(easeIn, 0.25)).toBeLessThan(2.5)
    expect(sampleKeys(easeIn, 0.25)).toBeGreaterThan(0)
    expect(easeAt([0.42, 0, 0.58, 1], 0.5)).toBeCloseTo(0.5)
    // out-of-range x control points are clamped rather than asserting.
    expect(Number.isFinite(easeAt([-0.2, 1.5, 1.3, -0.4], 0.3))).toBe(true)
  })

  it('a same-t pair jumps at exactly that phase', () => {
    const keys: PatchKeyframe[] = [
      { t: 0, v: 0, ease: null },
      { t: 0.5, v: 1, ease: null },
      { t: 0.5, v: -1, ease: null },
      { t: 1, v: 0, ease: null },
    ]
    expect(sampleKeys(keys, 0.5 - 1e-9)).toBeCloseTo(1)
    expect(sampleKeys(keys, 0.5)).toBe(-1)
    // The real sleeping z2 track, phase-shifted, has such a pair.
    const z2 = shiftTrackPhase(patchLoaderSleeping.tracks.z2!).props.translateX!
    const i = z2.findIndex((k, j) => j > 0 && k.t === z2[j - 1]!.t)
    expect(i).toBeGreaterThan(0)
    expect(sampleKeys(z2, z2[i]!.t - 1e-9)).toBeCloseTo(z2[i - 1]!.v)
    expect(sampleKeys(z2, z2[i]!.t)).toBe(z2[i]!.v)
  })

  it('is periodic: no drift by construction', () => {
    for (const [, art] of ALL_LOADERS) {
      for (const track of Object.values(art.tracks)) {
        // Off the jump instants: exactly at a discontinuity either side is right.
        for (const elapsed of [137, 911, 2_345]) {
          const at = sampleTrack(track, trackPhase(track, elapsed))
          for (const k of [1, 100]) {
            const later = sampleTrack(track, trackPhase(track, elapsed + k * track.duration * 1000))
            for (const prop of Object.keys(at) as (keyof typeof at)[])
              expect(later[prop]).toBeCloseTo(at[prop], 6)
          }
        }
      }
    }
  })

  it('a negative delay matches the phase-shifted track from assistant-core', () => {
    for (const [, art] of ALL_LOADERS) {
      for (const track of Object.values(art.tracks)) {
        const shifted = shiftTrackPhase(track)
        for (const elapsed of [0, 250, 1_000, 2_999]) {
          const direct = sampleTrack(track, trackPhase(track, elapsed))
          const viaShift = sampleTrack(shifted, trackPhase(shifted, elapsed))
          for (const prop of Object.keys(direct) as (keyof typeof direct)[])
            expect(direct[prop]).toBeCloseTo(viaShift[prop], 4)
        }
      }
    }
  })

  it('holds the first frame until a positive delay has passed', () => {
    const track: PatchMotionTrack = {
      pivot: [0, 0],
      duration: 2,
      delay: 0.5,
      props: { opacity: [{ t: 0, v: 0, ease: null }, { t: 1, v: 1, ease: null }] },
    }
    expect(trackPhase(track, 0)).toBe(0)
    expect(trackPhase(track, 400)).toBe(0)
    expect(trackPhase(track, 1500)).toBeCloseTo(0.5)
  })

  it('clamps bezier x control points to [0, 1]', () => {
    expect(clampEase([-0.2, 1.5, 1.3, -0.4])).toEqual([0, 1.5, 1, -0.4])
    expect(clampEase([0.42, 0, 0.58, 1])).toEqual([0.42, 0, 0.58, 1])
  })
})
