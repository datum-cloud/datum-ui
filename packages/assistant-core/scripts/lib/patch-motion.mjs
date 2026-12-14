/**
 * Loader motion helpers for the generator: validate motion.json tracks,
 * cross-check them against the loader SVG's own CSS, and bake a track's rest
 * frame into static art.
 *
 * @typedef {import('../../src/patch-types').PatchArt} PatchArt
 * @typedef {import('../../src/patch-types').PatchNode} PatchNode
 * @typedef {import('../../src/patch-types').PatchMotionTrack} PatchMotionTrack
 */

const PROPS = ['translateX', 'translateY', 'rotate', 'scaleX', 'scaleY', 'opacity']
const IDENTITY = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }
const PIVOT_TOLERANCE = 0.05
const EPSILON = 1e-9
const NUM = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)`
const CSS_RULE = new RegExp(
  String.raw`([^{}@]+)\{transform-origin:(${NUM})px (${NUM})px;animation:[\w-]+ (${NUM})s infinite(?: (${NUM})s)?\}`,
  'g',
)

/** Same rule as src/patch.ts `trackIdFor`. */
const trackIdFor = id => id.replace(/-2$/, '')
const isNumber = value => typeof value === 'number' && Number.isFinite(value)
const fmt = value => String(Number(value.toFixed(4)) + 0)

/**
 * Validate and copy one variant's `tracks` from motion.json.
 *
 * @param {unknown} raw
 * @param {string} file used in error messages
 * @returns {Record<string, PatchMotionTrack>} the tracks
 */
export function readTracks(raw, file) {
  const fail = (message) => {
    throw new Error(`patch-motion: ${file}: ${message}`)
  }
  if (raw === null || typeof raw !== 'object') {
    fail('tracks must be an object')
  }
  const tracks = {}
  for (const [id, track] of Object.entries(raw)) {
    const { pivot, duration, delay, props } = track ?? {}
    if (!Array.isArray(pivot) || pivot.length !== 2 || !pivot.every(isNumber)) {
      fail(`track "${id}" pivot must be [x, y]`)
    }
    if (!isNumber(duration) || duration <= 0 || !isNumber(delay)) {
      fail(`track "${id}" needs a positive duration and a numeric delay`)
    }
    if (props === null || typeof props !== 'object') {
      fail(`track "${id}" props must be an object`)
    }
    const out = {}
    for (const [prop, keys] of Object.entries(props)) {
      if (!PROPS.includes(prop)) {
        fail(`track "${id}" animates unsupported prop "${prop}"`)
      }
      if (!Array.isArray(keys) || keys.length < 2 || keys[0].t !== 0 || keys[keys.length - 1].t !== 1) {
        fail(`track "${id}" ${prop} keyframes must run from t = 0 to t = 1`)
      }
      out[prop] = keys.map((key, i) => {
        const { t, v, ease } = key
        if (!isNumber(t) || !isNumber(v) || (i > 0 && t < keys[i - 1].t)) {
          fail(`track "${id}" ${prop} keyframe ${i} needs ascending numeric t and v`)
        }
        if (ease !== null && !(Array.isArray(ease) && ease.length === 4 && ease.every(isNumber))) {
          fail(`track "${id}" ${prop} keyframe ${i} ease must be null or [x1, y1, x2, y2]`)
        }
        return { t, v, ease: ease === null ? null : [...ease] }
      })
    }
    tracks[id] = { pivot: [...pivot], duration, delay, props: out }
  }
  return tracks
}

/**
 * Throw unless every track matches the loader SVG's CSS (transform-origin
 * within 0.05, duration and delay exactly) and every CSS-animated id has a track.
 *
 * @param {string} svg
 * @param {Record<string, PatchMotionTrack>} tracks
 * @param {string} file used in error messages
 */
export function checkLoaderTracks(svg, tracks, file) {
  const fail = (message) => {
    throw new Error(`patch-motion: ${file}: ${message}`)
  }
  const style = /<style>([\s\S]*?)<\/style>/.exec(svg)?.[1] ?? ''
  const rules = new Map()
  for (const match of style.matchAll(CSS_RULE)) {
    const [, selectors, x, y, duration, delay] = match
    for (const selector of selectors.split(',')) {
      const id = /^\s*#([\w-]+)\s*$/.exec(selector)?.[1]
      if (id === undefined) {
        fail(`unsupported CSS selector "${selector.trim()}"`)
      }
      rules.set(id, { pivot: [Number(x), Number(y)], duration: Number(duration), delay: Number(delay ?? 0) })
    }
  }
  for (const [id, track] of Object.entries(tracks)) {
    const rule = rules.get(id)
    if (rule === undefined) {
      fail(`track "${id}" has no CSS rule in the SVG`)
    }
    const [dx, dy] = [track.pivot[0] - rule.pivot[0], track.pivot[1] - rule.pivot[1]]
    if (Math.abs(dx) > PIVOT_TOLERANCE || Math.abs(dy) > PIVOT_TOLERANCE) {
      fail(`track "${id}" pivot [${track.pivot}] differs from CSS transform-origin [${rule.pivot}]`)
    }
    if (Math.abs(track.duration - rule.duration) > EPSILON) {
      fail(`track "${id}" duration ${track.duration}s differs from CSS ${rule.duration}s`)
    }
    if (Math.abs(track.delay - rule.delay) > EPSILON) {
      fail(`track "${id}" delay ${track.delay}s differs from CSS ${rule.delay}s`)
    }
  }
  for (const id of rules.keys()) {
    if (!(trackIdFor(id) in tracks)) {
      fail(`CSS animates "#${id}" but motion.json has no "${trackIdFor(id)}" track`)
    }
  }
}

function restOf(track) {
  const rest = { ...IDENTITY }
  for (const prop of PROPS) {
    if (track.props[prop] !== undefined) {
      rest[prop] = track.props[prop][0].v
    }
  }
  return rest
}

/**
 * SVG `transform` for a track's rest frame, matching CSS
 * `transform-origin: pivot; transform: translate() rotate() scale()`, or
 * `undefined` at identity.
 *
 * @param {PatchMotionTrack} track
 * @returns {string | undefined} the transform
 */
export function restTransform(track) {
  const { translateX: tx, translateY: ty, rotate, scaleX, scaleY } = restOf(track)
  const turns = rotate !== 0
  const scales = scaleX !== 1 || scaleY !== 1
  if (!turns && !scales) {
    return tx === 0 && ty === 0 ? undefined : `translate(${fmt(tx)} ${fmt(ty)})`
  }
  const [px, py] = track.pivot
  return [
    `translate(${fmt(px + tx)} ${fmt(py + ty)})`,
    ...(turns ? [`rotate(${fmt(rotate)})`] : []),
    ...(scales ? [`scale(${fmt(scaleX)} ${fmt(scaleY)})`] : []),
    `translate(${fmt(-px)} ${fmt(-py)})`,
  ].join(' ')
}

/**
 * Static art showing a loader's rest frame: parts listed in `drop` are
 * removed, and each remaining part with a track gets its non-identity rest
 * transform and opacity baked in as props.
 *
 * @param {PatchArt} art
 * @param {Record<string, PatchMotionTrack>} tracks
 * @param {string[]} drop part ids to remove
 * @returns {PatchArt} new art; the input is not modified
 */
export function restFrameArt(art, tracks, drop) {
  const dropped = new Set(drop)
  const bake = nodes => nodes
    .filter(node => node.id === undefined || !dropped.has(node.id))
    .map((node) => {
      const track = node.id === undefined ? undefined : tracks[trackIdFor(node.id)]
      let props = node.props
      if (track !== undefined) {
        const transform = restTransform(track)
        const { opacity } = restOf(track)
        props = {
          ...props,
          ...(transform === undefined ? {} : { transform }),
          ...(opacity === 1 ? {} : { opacity }),
        }
      }
      return { ...node, props, ...(node.children ? { children: bake(node.children) } : {}) }
    })
  return { width: art.width, height: art.height, nodes: bake(art.nodes), masks: art.masks }
}
