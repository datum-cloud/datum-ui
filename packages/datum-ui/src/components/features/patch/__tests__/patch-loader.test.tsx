import type { PatchLoaderArt, PatchMotionTrack, PatchNode } from '@datum-cloud/datum-ui-assistant-core'
import type { ComponentType } from 'react'
import { patchLoaderCurious, patchLoaderSleeping, restValues, shiftTrackPhase, trackIdFor } from '@datum-cloud/datum-ui-assistant-core'
import { act, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as patch from '../index'
import { PatchLoaderBlissful, PatchLoaderCurious, PatchLoaderSleeping } from '../index'
import { clampEase, loaderMotion, SETTLE_SECONDS, settleMotion, strictTimes } from '../loader-motion'
import { PatchLoader } from '../patch-loader'

type Props = Record<string, unknown>

// Real motion components, wrapped so tests can see what each one is given.
const mocks = vi.hoisted(() => ({ reduced: false, rendered: [] as Props[] }))

vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>()
  const { createElement } = await import('react')
  const record = (tag: 'g' | 'ellipse' | 'circle' | 'path') => {
    const Real = actual.motion[tag] as ComponentType<Props>
    return (props: Props) => {
      mocks.rendered.push(props)
      return createElement(Real, props)
    }
  }
  return {
    ...actual,
    // Forces reduced motion on, or defers to the real hook (and MotionConfig).
    useReducedMotionConfig: () => {
      const config = actual.useReducedMotionConfig()
      return mocks.reduced || config
    },
    motion: { g: record('g'), ellipse: record('ellipse'), circle: record('circle'), path: record('path') },
  }
})

beforeEach(() => {
  mocks.reduced = false
  mocks.rendered = []
})

function trackedNodes(nodes: readonly PatchNode[], art: PatchLoaderArt): PatchNode[] {
  return nodes.flatMap(node => [
    ...(node.id !== undefined && art.tracks[trackIdFor(node.id)] ? [node] : []),
    ...trackedNodes(node.children ?? [], art),
  ])
}

const SAME_T_TRACK: PatchMotionTrack = {
  pivot: [10, 20],
  duration: 2,
  delay: 0,
  props: {
    opacity: [
      { t: 0, v: 0, ease: null },
      { t: 0.5, v: 1, ease: null },
      { t: 0.5, v: 0, ease: null },
      { t: 1, v: 0, ease: null },
    ],
  },
}

describe('patch loaders', () => {
  it('announces as a status', () => {
    const { container } = render(<PatchLoaderCurious />)
    const root = screen.getByRole('status')
    expect(root.getAttribute('aria-label')).toBe('Loading')
    expect(container.firstElementChild).toBe(root)
    expect(root.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('label overrides', () => {
    render(<PatchLoaderCurious label="Thinking" />)
    expect(screen.getByRole('status', { name: 'Thinking' })).toBeTruthy()
  })

  it('applies className to the root', () => {
    render(<PatchLoaderCurious className="h-8 w-auto" />)
    expect(screen.getByRole('status').getAttribute('class')).toContain('h-8 w-auto')
  })

  it('centres the figure in whatever box the caller gives it', () => {
    render(<PatchLoaderCurious className="size-7" />)
    expect(screen.getByRole('status').getAttribute('class')!.split(' '))
      .toEqual(expect.arrayContaining(['inline-flex', 'items-center', 'justify-center', 'size-7']))
  })

  it('draws the full Curious art on its whole canvas', () => {
    const { container } = render(<PatchLoaderCurious />)
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 240 280')
  })

  it('animates every tracked part with its phase-shifted track', () => {
    render(<PatchLoaderSleeping />)
    const tracked = trackedNodes(patchLoaderSleeping.nodes, patchLoaderSleeping)
    expect(mocks.rendered).toHaveLength(tracked.length)
    for (const props of mocks.rendered) {
      const animate = props.animate as Record<string, number[]>
      const transition = props.transition as Record<string, { delay: number, times: number[], ease: number[][], repeat: number }>
      expect(Object.keys(animate).length).toBeGreaterThan(0)
      for (const key of Object.keys(animate)) {
        expect(['x', 'y', 'rotate', 'scaleX', 'scaleY', 'opacity']).toContain(key)
        const { delay, times, ease, repeat } = transition[key]!
        expect(delay).toBeGreaterThanOrEqual(0)
        expect(repeat).toBe(Infinity)
        expect(times).toHaveLength(animate[key]!.length)
        expect(ease).toHaveLength(times.length - 1)
        times.forEach((t, i) => {
          expect(Number.isFinite(t)).toBe(true)
          if (i > 0)
            expect(t).toBeGreaterThan(times[i - 1]!)
        })
        expect(times[0]).toBe(0)
        expect(times.at(-1)).toBe(1)
      }
    }
  })

  it('starts each animated part on its first keyframe', () => {
    render(<PatchLoaderSleeping />)
    expect(mocks.rendered.length).toBeGreaterThan(0)
    for (const props of mocks.rendered) {
      const animate = props.animate as Record<string, number[]>
      const initial = props.initial as Record<string, number>
      expect(Object.keys(initial).sort()).toEqual(Object.keys(animate).sort())
      for (const key of Object.keys(animate))
        expect(initial[key]).toBe(animate[key]![0])
    }
  })

  it('maps source props to motion keys', () => {
    const z2 = loaderMotion(patchLoaderSleeping.tracks.z2!)
    const shifted = shiftTrackPhase(patchLoaderSleeping.tracks.z2!)
    expect(Object.keys(z2.animate).sort()).toEqual(['opacity', 'scaleX', 'scaleY', 'x', 'y'])
    expect(z2.animate.x).toEqual(shifted.props.translateX!.map(k => k.v))
    expect(z2.animate.y).toEqual(shifted.props.translateY!.map(k => k.v))
    expect(z2.transition.x!.duration).toBe(3.6)
  })

  it('sets the pivot in view-box space', () => {
    const { container } = render(<PatchLoaderBlissful />)
    const hop = mocks.rendered.find(p => (p.animate as Props).y !== undefined && (p.style as Props).originX === '149px')!
    expect(hop.style).toEqual({ originX: '149px', originY: '262px', transformBox: 'view-box' })
    // motion keeps the pivot when it builds the element's style
    const styled = [...container.querySelectorAll<SVGElement>('g[style]')]
    const hopEl = styled.find(g => g.style.transformOrigin === '149px 262px 0')!
    expect(hopEl.style.getPropertyValue('transform-box')).toBe('view-box')
    expect(hopEl.style.transform).toMatch(/^translate\(.*\) rotate\(.*\) scale\(.*\)$/)
  })

  it('orders transforms translate, rotate, scale like the source', () => {
    const { transformTemplate } = loaderMotion(patchLoaderSleeping.tracks.z1!)
    expect(transformTemplate({ x: '-3px', y: '8px', scaleX: 0.6, scaleY: 0.6, rotate: '10deg' }))
      .toBe('translate(-3px, 8px) rotate(10deg) scale(0.6, 0.6)')
    expect(transformTemplate({ rotate: '5deg' })).toBe('translate(0px, 0px) rotate(5deg) scale(1, 1)')
  })

  it('nests child parts inside the parent part', () => {
    const { container } = render(<PatchLoaderCurious />)
    const parts = mocks.rendered.map(p => (p.style as Props).originX)
    expect(parts).toContain('118.4px') // all
    expect(parts).toContain('54.7px') // arm
    // arm and face render inside all's <g>, not beside it
    const all = [...container.querySelectorAll<SVGGElement>('svg > g')]
      .find(g => g.style.transformOrigin.startsWith('118.4px'))!
    const inner = [...all.querySelectorAll<SVGGElement>('g')].map(g => g.style.transformOrigin)
    expect(inner).toContain('54.7px 176.9px 0')
    expect(inner).toContain('100.9px 114.7px 0')
  })

  it('reduced motion renders the rest frame', () => {
    mocks.reduced = true
    const { container } = render(<PatchLoaderSleeping />)
    expect(mocks.rendered).toHaveLength(0)
    expect(container.querySelectorAll('[style]')).toHaveLength(0)
    const transformed = [...container.querySelectorAll('[transform]')]
    // z1-z3 start shrunk, offset and hidden; body and shadow start at identity
    expect(transformed).toHaveLength(3)
    for (const el of transformed)
      expect(el.getAttribute('opacity')).toBe('0')
    expect(transformed.map(el => el.getAttribute('transform'))).toContain(
      'translate(215 95.7) scale(0.6 0.6) translate(-218 -87.7)',
    )
  })

  it('reduced motion keeps rest opacity and identity parts untransformed', () => {
    mocks.reduced = true
    const { container } = render(<PatchLoaderCurious />)
    expect(mocks.rendered).toHaveLength(0)
    expect(container.querySelectorAll('[transform]')).toHaveLength(0)
    expect(container.querySelectorAll('circle[opacity="0.25"]')).toHaveLength(3)
  })

  it('honours MotionConfig reducedMotion="always"', () => {
    const { container } = render(
      <MotionConfig reducedMotion="always">
        <PatchLoaderSleeping />
        <PatchLoaderCurious />
      </MotionConfig>,
    )
    expect(mocks.rendered).toHaveLength(0)
    expect(container.querySelectorAll('[style]')).toHaveLength(0)
  })

  it('server-renders the static rest frame', () => {
    const html = renderToString(<PatchLoaderSleeping />)
    expect(mocks.rendered).toHaveLength(0)
    const host = document.createElement('div')
    host.innerHTML = html
    expect(host.querySelectorAll('[style]')).toHaveLength(0)
    const transformed = [...host.querySelectorAll('[transform]')]
    expect(transformed).toHaveLength(3)
    for (const el of transformed)
      expect(el.getAttribute('opacity')).toBe('0')
  })

  it.each([
    ['on', true],
    ['off', false],
  ])('hydrates server markup without errors with reduced motion %s', async (_, reduced) => {
    // The server cannot know the preference, so it renders with it unknown.
    const html = renderToString(<PatchLoaderSleeping />)
    mocks.reduced = reduced
    mocks.rendered = []
    const host = document.createElement('div')
    host.innerHTML = html
    document.body.appendChild(host)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let root: ReturnType<typeof hydrateRoot> | undefined
      await act(async () => {
        root = hydrateRoot(host, <PatchLoaderSleeping />, { onRecoverableError: e => console.error(e) })
      })
      expect(errors).not.toHaveBeenCalled()
      // After hydration the client picks its branch.
      if (reduced)
        expect(mocks.rendered).toHaveLength(0)
      else
        expect(mocks.rendered.length).toBeGreaterThan(0)
      act(() => root!.unmount())
    }
    finally {
      errors.mockRestore()
      host.remove()
    }
  })

  it('no style elements or ids leak', () => {
    const { container } = render(
      <>
        <PatchLoaderSleeping />
        <PatchLoaderSleeping />
      </>,
    )
    expect(container.querySelector('style')).toBeNull()
    const partIds = new Set(trackedNodes(patchLoaderSleeping.nodes, patchLoaderSleeping).map(n => n.id))
    const prefixes = [...container.querySelectorAll('svg')].map((svg) => {
      const ids = [...svg.querySelectorAll('[id]')].map(e => e.getAttribute('id')!)
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) {
        expect(partIds.has(id)).toBe(false)
        expect(id).toMatch(/-sleeping-mask$/)
      }
      return ids[0]!.replace(/-sleeping-mask$/, '')
    })
    expect(prefixes[0]).not.toBe(prefixes[1])
  })

  it('exports only the three loaders beside the poses', () => {
    const loaders = Object.keys(patch).filter(k => k.startsWith('PatchLoader')).sort()
    expect(loaders).toEqual(['PatchLoaderBlissful', 'PatchLoaderCurious', 'PatchLoaderSleeping'])
  })

  it('every loader renders as one status', () => {
    for (const Loader of [PatchLoaderBlissful, PatchLoaderCurious, PatchLoaderSleeping]) {
      const { unmount } = render(<Loader />)
      expect(screen.getAllByRole('status')).toHaveLength(1)
      unmount()
    }
    expect(patchLoaderCurious.tracks.all).toBeDefined()
  })
})

describe('loader motion helpers', () => {
  it('nudges a same-t pair so times stay strictly increasing', () => {
    const times = strictTimes([0, 0.5, 0.5, 1])
    expect(times[1]).toBe(0.5)
    expect(times[2]).toBeGreaterThan(0.5)
    expect(times[2]! - 0.5).toBeLessThan(1e-5)
    expect(times[3]).toBe(1)
    expect(strictTimes([0, 1, 1])).toEqual([0, 1 - 1e-6, 1])
  })

  it('handles a same-t pair in a track without NaN', () => {
    const { animate, transition } = loaderMotion(SAME_T_TRACK)
    expect(animate.opacity).toEqual([0, 1, 0, 0])
    const { times } = transition.opacity!
    expect(times.every(Number.isFinite)).toBe(true)
    expect(times[2]).toBeGreaterThan(times[1]!)
  })

  it('real sleeping data with an instant jump stays strictly increasing', () => {
    const raw = shiftTrackPhase(patchLoaderSleeping.tracks.z2!).props.translateX!.map(k => k.t)
    expect(new Set(raw).size).toBeLessThan(raw.length) // the source has a same-t pair
    const { times } = loaderMotion(patchLoaderSleeping.tracks.z2!).transition.x!
    times.forEach((t, i) => i > 0 && expect(t).toBeGreaterThan(times[i - 1]!))
  })

  it('clamps bezier x control points to [0, 1]', () => {
    expect(clampEase([-0.2, 1.5, 1.3, -0.4])).toEqual([0, 1.5, 1, -0.4])
    expect(clampEase([0.42, 0, 0.58, 1])).toEqual([0.42, 0, 0.58, 1])
  })
})

describe('internal loader modes', () => {
  const bounds = patchLoaderCurious.bounds
  const viewBox = `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`

  it('crops to the figure bounds and lets dots and shadow draw outside', () => {
    const { container } = render(<PatchLoader art={patchLoaderCurious} cropToBounds svgStyle={{ height: 32 }} />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe(viewBox)
    expect(svg.style.overflow).toBe('visible')
    expect(svg.style.height).toBe('32px')
  })

  it('a decorative loader is hidden from assistive tech with no status', () => {
    const { container } = render(<PatchLoader art={patchLoaderCurious} decorative label="Thinking" />)
    expect(screen.queryByRole('status')).toBeNull()
    const root = container.firstElementChild!
    expect(root.getAttribute('aria-hidden')).toBe('true')
    expect(root.hasAttribute('aria-label')).toBe(false)
  })

  it('settling eases every part to its rest values, fading loader-only parts', () => {
    render(<PatchLoader art={patchLoaderCurious} settling />)
    const tracked = trackedNodes(patchLoaderCurious.nodes, patchLoaderCurious)
    expect(mocks.rendered).toHaveLength(tracked.length)
    tracked.forEach((node, i) => {
      const props = mocks.rendered[i]!
      const id = trackIdFor(node.id!)
      expect(props.animate).toEqual(settleMotion(patchLoaderCurious.tracks[id]!, id).animate)
      const transition = props.transition as { duration: number, repeat?: number }
      expect(transition.duration).toBe(SETTLE_SECONDS)
      expect(transition.repeat).toBeUndefined()
    })
  })

  it('reduced motion ignores settling and renders the rest frame', () => {
    mocks.reduced = true
    render(<PatchLoader art={patchLoaderCurious} settling />)
    expect(mocks.rendered).toHaveLength(0)
  })
})

describe('settleMotion', () => {
  it('targets each animated prop\'s rest value over 200 ms, once', () => {
    const track = patchLoaderCurious.tracks.face!
    const rest = restValues(track)
    const { animate, transition, style } = settleMotion(track, 'face')
    expect(animate).toEqual({ x: rest.translateX, y: rest.translateY })
    expect(SETTLE_SECONDS).toBe(0.2)
    expect(transition).toEqual({ duration: 0.2, ease: 'easeOut' })
    expect(style).toEqual(loaderMotion(track).style)
  })

  it('fades parts the static pose leaves out', () => {
    for (const id of ['shadow', 'dot1', 'dot2', 'dot3']) {
      const { animate } = settleMotion(patchLoaderCurious.tracks[id]!, id)
      expect(animate.opacity, id).toBe(0)
    }
  })
})
