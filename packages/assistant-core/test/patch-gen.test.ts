import type { PatchArt, PatchLoaderArt, PatchMotionTrack, PatchNode } from '../src/patch-types'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs script helper, no type declarations
import { artBounds } from '../scripts/lib/patch-bounds.mjs'
// @ts-expect-error -- plain .mjs script helper, no type declarations
import { checkLoaderTracks, restFrameArt, restTransform } from '../scripts/lib/patch-motion.mjs'
// @ts-expect-error -- plain .mjs script helper, no type declarations
import { parsePatchSvg, poseExportName } from '../scripts/lib/patch-svg.mjs'
import { trackIdFor } from '../src/patch'
import * as gen from '../src/patch.gen'

const posesDir = path.resolve(import.meta.dirname, '..', 'assets', 'patch', 'poses')
const loadersDir = path.resolve(import.meta.dirname, '..', 'assets', 'patch', 'loaders')
const read = (name: string): string => fs.readFileSync(path.join(posesDir, name), 'utf8')
const readLoader = (name: string): string => fs.readFileSync(path.join(loadersDir, name), 'utf8')
const parse = (name: string): PatchArt => parsePatchSvg(read(name), name)

function walk(nodes: readonly PatchNode[], visit: (node: PatchNode) => void): void {
  for (const node of nodes) {
    visit(node)
    if (node.children) {
      walk(node.children, visit)
    }
  }
}

function wrap(inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" fill="none">${inner}</svg>`
}
const PATH = '<path d="M0 0L1 1Z" fill="#4D6356"/>'

/** Every path's props in document order, ignoring the groups that wrap them. */
function flattenPaths(nodes: readonly PatchNode[]): Record<string, unknown>[] {
  const paths: Record<string, unknown>[] = []
  walk(nodes, (node) => {
    expect(node.props, `${node.id ?? node.type} must not be transformed at rest`).not.toHaveProperty('transform')
    if (node.type === 'path') {
      paths.push({ ...node.props })
    }
  })
  return paths
}

/** Path data split into its command letters and numbers (absolute M, L, H, V, C, Z only). */
function pathNumbers(d: string): { commands: string[], values: number[] } {
  const commands = d.match(/[a-z]/gi) ?? []
  for (const command of commands) {
    expect('MLHVCZ', `unsupported path command ${command}`).toContain(command)
  }
  return { commands, values: (d.match(/-?(?:\d+(?:\.\d*)?|\.\d+)/g) ?? []).map(Number) }
}

/** Path data moved by (dx, dy), as numbers per command. */
function translatePath(d: string, dx: number, dy: number): { commands: string[], values: number[] } {
  const commands: string[] = []
  const values: number[] = []
  for (const [, command, args] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const { values: nums } = pathNumbers(args)
    commands.push(command)
    if (command === 'H') {
      values.push(...nums.map(x => x + dx))
    }
    else if (command === 'V') {
      values.push(...nums.map(y => y + dy))
    }
    else {
      values.push(...nums.map((v, i) => v + (i % 2 === 0 ? dx : dy)))
    }
  }
  return { commands, values }
}

describe('poseExportName', () => {
  it('turns file bases into camelCase export names', () => {
    expect(poseExportName('on-fire')).toBe('patchOnFire')
    expect(poseExportName('helpful')).toBe('patchHelpful')
  })
})

describe('parsePatchSvg', () => {
  it('parses a pose into width, height and nodes', () => {
    const art = parse('helpful.svg')
    expect(art.width).toBe(255)
    expect(art.height).toBe(307)
    expect(art.nodes.length).toBeGreaterThan(0)
    expect(art.masks).toEqual([])
  })

  it('normalises colours', () => {
    for (const file of fs.readdirSync(posesDir)) {
      walk(parse(file).nodes, (node) => {
        for (const key of ['fill', 'stroke']) {
          if (key in node.props) {
            expect(String(node.props[key]), `${file} ${key}`).toMatch(/^(#[0-9A-F]{6}|none)$/)
          }
        }
      })
    }
  })

  it('extracts masks with local names', () => {
    const art = parse('sleeping.svg')
    expect(art.masks[0].name).toBe('sleeping-mask')
    let masked = 0
    walk(art.nodes, (node) => {
      if (node.mask === 'sleeping-mask') {
        masked++
      }
      expect(JSON.stringify(node.props)).not.toContain('url(#')
    })
    expect(masked).toBe(1)
  })

  it('drops mask-type:luminance', () => {
    for (const file of ['sleeping.svg', 'celebratory.svg', 'surprised.svg']) {
      const art = parse(file)
      expect(art.masks).toHaveLength(1)
      for (const mask of art.masks) {
        expect(mask.props).not.toHaveProperty('style')
      }
    }
  })

  it('camelCases and numbers attributes', () => {
    const [node] = parse('helpful.svg').nodes
    expect(node.props.strokeWidth).toBe(4.5)
    expect(node.props.strokeLinecap).toBe('round')
  })

  it('rejects unsupported input, naming the file', () => {
    const maskWith = (style: string): string =>
      wrap(`<defs><mask id="m" style="${style}">${PATH}</mask></defs>${PATH}`)
    const bad: Record<string, string> = {
      transform: wrap('<path d="M0 0L1 1Z" transform="rotate(5)"/>'),
      image: wrap('<image href="x.png"/>'),
      gradient: wrap('<linearGradient id="g"><stop offset="0"/></linearGradient>'),
      unknownElement: wrap('<rect width="1" height="1"/>'),
      style: wrap(`<style>.a{fill:red}</style>${PATH}`),
      classAttr: wrap('<path d="M0 0L1 1Z" class="a"/>'),
      maskStyle: maskWith('mask-type:alpha'),
      unbalancedGroup: wrap(`<g>${PATH}`),
      closeWithoutOpen: wrap(`${PATH}</g>`),
      badColour: wrap('<path d="M0 0L1 1Z" fill="url(#g)"/>'),
      namedColour: wrap('<path d="M0 0L1 1Z" fill="red"/>'),
      badCommand: wrap('<path d="M0 0A1 1 0 0 1 2 2Z"/>'),
      offsetViewBox: `<svg viewBox="5 5 10 10">${PATH}</svg>`,
      sizedRoot: `<svg viewBox="0 0 10 10" width="10">${PATH}</svg>`,
      undefinedMask: wrap(`<g mask="url(#nope)">${PATH}</g>`),
      stray: wrap(`${PATH}<!-- hi -->`),
      roleOnPose: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" role="img">${PATH}</svg>`,
    }
    for (const [label, svg] of Object.entries(bad)) {
      expect(() => parsePatchSvg(svg, `bad-${label}.svg`), label).toThrow(`bad-${label}.svg`)
    }
  })

  it('accepts the supported shapes', () => {
    const art = parsePatchSvg(
      wrap(
        '<g><ellipse cx="1" cy="2" rx="3" ry="4" fill="white"/><circle cx="1" cy="1" r="2" fill="none"/></g>',
      ),
      'ok.svg',
    )
    expect(art.nodes[0].type).toBe('g')
    expect(art.nodes[0].children?.map(n => n.type)).toEqual(['ellipse', 'circle'])
    expect(art.nodes[0].children?.[0].props.fill).toBe('#FFFFFF')
  })
})

describe('parsePatchSvg loader mode', () => {
  const loader = { kind: 'loader' }

  it('drops <style>, class and the root role/aria-label', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" fill="none" role="img" aria-label="x"><style>
#a{transform-origin:1px 2px;animation:a-k 1s infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<g id="a" class="a">${PATH}</g></svg>`
    const art = parsePatchSvg(svg, 'loader.svg', loader)
    expect(art.nodes).toHaveLength(1)
    expect(art.nodes[0].id).toBe('a')
    expect(art.nodes[0].props).toEqual({})
  })

  it('still rejects what renderers cannot draw', () => {
    expect(() => parsePatchSvg(wrap('<path d="M0 0L1 1Z" transform="rotate(5)"/>'), 'bad.svg', loader)).toThrow('bad.svg')
    expect(() => parsePatchSvg(wrap(`<g role="img">${PATH}</g>`), 'bad.svg', loader)).toThrow('bad.svg')
  })

  it('parses every delivered loader', () => {
    for (const file of fs.readdirSync(loadersDir).filter(f => f.endsWith('.svg'))) {
      expect(() => parsePatchSvg(readLoader(file), file, loader), file).not.toThrow()
    }
  })
})

describe('checkLoaderTracks', () => {
  const svg = readLoader('datum-loader-sleeping.svg')
  const motion = JSON.parse(readLoader('motion.json'))
  const tracks: Record<string, PatchMotionTrack> = motion.loaders.sleeping.variants.full.tracks

  it('accepts the delivered tracks', () => {
    expect(() => checkLoaderTracks(svg, tracks, 'sleeping.svg')).not.toThrow()
  })

  it('throws when a pivot is off by more than 0.05', () => {
    const off = { ...tracks, z2: { ...tracks.z2, pivot: [178.3, 64.7] } }
    expect(() => checkLoaderTracks(svg, off, 'sleeping.svg')).toThrow(/sleeping\.svg.*z2.*pivot/)
  })

  it('throws when a delay disagrees with the CSS', () => {
    const off = { ...tracks, z3: { ...tracks.z3, delay: 0 } }
    expect(() => checkLoaderTracks(svg, off, 'sleeping.svg')).toThrow(/z3.*delay/)
  })

  it('throws when a track has no CSS rule', () => {
    const extra = { ...tracks, nope: tracks.z1 }
    expect(() => checkLoaderTracks(svg, extra, 'sleeping.svg')).toThrow(/nope/)
  })
})

describe('restTransform', () => {
  const base: PatchMotionTrack = { pivot: [10, 20], duration: 1, delay: 0, props: {} }
  const at = (props: Record<string, number>): PatchMotionTrack => ({
    ...base,
    props: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, [{ t: 0, v, ease: null }, { t: 1, v, ease: null }]])),
  })

  it('is undefined at identity', () => {
    expect(restTransform(base)).toBeUndefined()
    expect(restTransform(at({ rotate: 0, scaleX: 1 }))).toBeUndefined()
  })

  it('uses a plain translate when nothing rotates or scales', () => {
    expect(restTransform(at({ translateX: -3, translateY: 8 }))).toBe('translate(-3 8)')
  })

  it('applies rotate and scale about the pivot, after translate', () => {
    expect(restTransform(at({ translateX: -3, translateY: 8, rotate: 5, scaleX: 0.6, scaleY: 0.6 })))
      .toBe('translate(7 28) rotate(5) scale(0.6 0.6) translate(-10 -20)')
  })
})

describe('restFrameArt', () => {
  it('bakes rest transforms and opacity, and drops listed parts', () => {
    const art = parsePatchSvg(wrap(`<ellipse id="shadow" cx="1" cy="1" rx="1" ry="1"/><g id="z1">${PATH}</g><g id="arm-2">${PATH}</g>`), 'rest.svg', { kind: 'loader' })
    const key = (v: number) => [{ t: 0, v, ease: null }, { t: 1, v: 0, ease: null }]
    const tracks = {
      z1: { pivot: [0, 0], duration: 1, delay: 0, props: { translateY: key(8), opacity: key(0) } },
      arm: { pivot: [2, 4], duration: 1, delay: 0, props: { rotate: key(-4) } },
    }
    const rest = restFrameArt(art, tracks, ['shadow'])
    expect(rest.nodes.map((n: PatchNode) => n.id)).toEqual(['z1', 'arm-2'])
    expect(rest.nodes[0].props).toEqual({ transform: 'translate(0 8)', opacity: 0 })
    expect(rest.nodes[1].props).toEqual({ transform: 'translate(2 4) rotate(-4) translate(-2 -4)' })
    expect(art.nodes).toHaveLength(3) // input untouched
  })
})

describe('generated loaders', () => {
  const loaders = gen.PATCH_LOADER_EXPORTS.map(name => [name, (gen as unknown as Record<string, PatchLoaderArt>)[name]] as const)

  it('exports the three full loaders and no lite variants', () => {
    expect([...gen.PATCH_LOADER_EXPORTS]).toEqual([
      'patchLoaderBlissful',
      'patchLoaderCurious',
      'patchLoaderSleeping',
    ])
    expect(Object.keys(gen).filter(name => /lite$/i.test(name))).toEqual([])
    expect(fs.readdirSync(loadersDir).filter(f => f.includes('-lite'))).toEqual([])
  })

  it('loaders carry tracks', () => {
    expect(gen.patchLoaderBlissful.tracks.hop.pivot).toEqual([149, 262])
    expect(gen.patchLoaderBlissful.tracks.hop.duration).toBe(1.2)
    expect(gen.patchLoaderSleeping.tracks.z2.delay).toBe(-1.2)
  })

  it('every animated node has a track', () => {
    // Parts that are static in some loader but always present; none currently lack a track.
    const allowedStatic = new Set(['shadow', 'body', 'all', 'hop'])
    for (const [name, art] of loaders) {
      walk(art.nodes, (node) => {
        if (node.id !== undefined) {
          expect(trackIdFor(node.id) in art.tracks || allowedStatic.has(node.id), `${name} ${node.id}`).toBe(true)
        }
      })
    }
  })

  it('loader output has no style or class props', () => {
    for (const [name, art] of loaders) {
      const all = [...art.nodes, ...art.masks.flatMap(m => m.children)]
      walk(all, (node) => {
        for (const prop of ['style', 'class', 'className']) {
          expect(node.props, `${name} ${node.id ?? node.type}`).not.toHaveProperty(prop)
        }
      })
      for (const mask of art.masks) {
        expect(mask.props).not.toHaveProperty('id')
        expect(mask.props).not.toHaveProperty('style')
      }
    }
  })

  it('matches the parsed loader SVG', () => {
    const { tracks, bounds: _bounds, ...art } = gen.patchLoaderSleeping
    expect(art).toEqual(parsePatchSvg(readLoader('datum-loader-sleeping.svg'), 'sleeping', { kind: 'loader' }))
    expect(Object.keys(tracks)).toEqual(['body', 'shadow', 'z1', 'z2', 'z3'])
  })

  it('curious pose is the curious loader rest frame, translated by the bounds offset', () => {
    // The compact avatar swaps PatchLoaderCurious (streaming) for PatchCurious (idle), each
    // cropped to its own bounds; the swap is seamless only while these stay the same drawing.
    const loader = gen.patchLoaderCurious
    const pose = gen.patchCurious
    const { tracks, bounds: _bounds, ...loaderArt } = loader
    const rest = restFrameArt(loaderArt, tracks, ['shadow', 'dot1', 'dot2', 'dot3'])
    const dx = pose.bounds.x - loader.bounds.x
    const dy = pose.bounds.y - loader.bounds.y
    const restPaths = flattenPaths(rest.nodes)
    const posePaths = flattenPaths(pose.nodes)
    expect(posePaths).toHaveLength(22)
    expect(restPaths).toHaveLength(posePaths.length)
    restPaths.forEach((restPath, i) => {
      const { d: restD, ...restProps } = restPath
      const { d: poseD, ...poseProps } = posePaths[i]
      expect(poseProps, `path ${i} props`).toEqual(restProps)
      const moved = translatePath(String(restD), dx, dy)
      const actual = pathNumbers(String(poseD))
      expect(actual.commands, `path ${i} commands`).toEqual(moved.commands)
      expect(actual.values, `path ${i} length`).toHaveLength(moved.values.length)
      actual.values.forEach((value, j) => {
        expect(Math.abs(value - moved.values[j]), `path ${i} value ${j}`).toBeLessThanOrEqual(0.1)
      })
    })
    expect(pose.bounds.width).toBeCloseTo(loader.bounds.width, 6)
    expect(pose.bounds.height).toBeCloseTo(loader.bounds.height, 6)
    expect(pose.masks).toEqual([])
    expect(rest.masks).toEqual([])
  })
})

describe('generated poses', () => {
  it('has exactly one export per pose file', () => {
    const files = fs.readdirSync(posesDir).filter(f => f.endsWith('.svg'))
    expect(files).toHaveLength(19)
    expect(gen.PATCH_POSE_EXPORTS).toHaveLength(19)
    expect([...gen.PATCH_POSE_EXPORTS].sort()).toEqual(
      files.map(f => poseExportName(f.replace(/\.svg$/, ''))).sort(),
    )
    for (const name of gen.PATCH_POSE_EXPORTS) {
      expect(gen, name).toHaveProperty(name)
    }
  })

  it('matches the parsed SVG', () => {
    const { bounds: _bounds, ...art } = gen.patchSleeping
    expect(art).toEqual(parse('sleeping.svg'))
  })
})

describe('artBounds', () => {
  const bounds = (inner: string) => artBounds(parsePatchSvg(wrap(inner), 'bounds.svg', { kind: 'loader' }))

  it('uses the cubic extremum, not the control-point hull', () => {
    // y(t) = 30t(1 - t) peaks at 7.5 for t = 0.5; the control points reach 10.
    expect(bounds('<path d="M0 0C0 10 10 10 10 0" stroke="none"/>')).toEqual({ x: 0, y: 0, width: 10, height: 7.5 })
  })

  it('covers H, V, L and implicit lineto segments', () => {
    expect(bounds('<path d="M2 3H8V9L1 5 4 1Z"/>')).toEqual({ x: 1, y: 1, width: 7, height: 8 })
  })

  it('expands by half the stroke width, inherited from groups', () => {
    expect(bounds('<path d="M0 0C0 10 10 10 10 0" stroke="#4D6356" stroke-width="2"/>'))
      .toEqual({ x: -1, y: -1, width: 12, height: 9.5 })
    expect(bounds('<g stroke="#4D6356" stroke-width="4"><circle cx="5" cy="5" r="1"/></g>'))
      .toEqual({ x: 2, y: 2, width: 6, height: 6 })
  })

  it('covers ellipses and circles', () => {
    expect(bounds('<ellipse cx="5" cy="5" rx="3" ry="1"/><circle cx="1" cy="9" r="0.5"/>'))
      .toEqual({ x: 0.5, y: 4, width: 7.5, height: 5.5 })
  })

  it('skips loader-only parts and mask contents', () => {
    const inner = '<defs><mask id="m"><circle cx="50" cy="50" r="40"/></mask></defs>'
      + '<g mask="url(#m)"><circle cx="5" cy="5" r="1"/></g>'
      + '<ellipse id="shadow" cx="5" cy="20" rx="9" ry="1"/>'
      + '<circle id="dot1" cx="-5" cy="-5" r="1"/><circle id="dot3-2" cx="-5" cy="-5" r="1"/>'
      + '<g id="z2"><circle cx="30" cy="30" r="1"/></g>'
    expect(bounds(inner)).toEqual({ x: 4, y: 4, width: 2, height: 2 })
  })

  it('throws on transformed geometry it cannot measure', () => {
    const art = parsePatchSvg(wrap('<circle cx="5" cy="5" r="1"/>'), 'bounds.svg')
    const moved = { ...art, nodes: [{ ...art.nodes[0], props: { ...art.nodes[0].props, transform: 'translate(1 1)' } }] }
    expect(() => artBounds(moved)).toThrow(/transform/)
  })
})

describe('generated bounds', () => {
  const all = [...gen.PATCH_POSE_EXPORTS, ...gen.PATCH_LOADER_EXPORTS]
    .map(name => [name, (gen as unknown as Record<string, PatchArt>)[name]] as const)

  it('every pose and loader has bounds inside its canvas', () => {
    for (const [name, art] of all) {
      const { x, y, width, height } = art.bounds
      expect(width, name).toBeGreaterThan(0)
      expect(height, name).toBeGreaterThan(0)
      expect(x, name).toBeGreaterThanOrEqual(0)
      expect(y, name).toBeGreaterThanOrEqual(0)
      expect(x + width, name).toBeLessThanOrEqual(art.width)
      expect(y + height, name).toBeLessThanOrEqual(art.height)
    }
  })

  it('curious loader body sits below the dots headroom', () => {
    // The body sits well below the canvas top, which is headroom for the dots.
    expect(gen.patchLoaderCurious.bounds.y).toBeGreaterThan(30)
  })

  it('records the art bounds computed from geometry', () => {
    const { bounds, ...art } = gen.patchHelpful
    expect(bounds).toEqual(artBounds(art))
  })
})
