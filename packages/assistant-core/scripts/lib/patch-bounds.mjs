/**
 * Tight bounding box of a Patch art's visible geometry, for renderers that
 * crop to the figure instead of the full canvas.
 *
 * Exact for the shapes the parser accepts: path segments M L H V C Z
 * (cubic extrema solved, not the control-point hull), circles and ellipses,
 * each grown by half its effective stroke width. Loader-only parts (shadow,
 * thinking dots, sleep z's) and mask contents are left out.
 *
 * @typedef {import('../../src/patch-types').PatchArt} PatchArt
 * @typedef {import('../../src/patch-types').PatchNode} PatchNode
 * @typedef {import('../../src/patch-types').PatchBounds} PatchBounds
 */

/** Same rule as src/patch.ts `trackIdFor`. */
const trackIdFor = id => id.replace(/-2$/, '')
const LOADER_ONLY = /^(?:shadow|dot[1-3]|z[1-3])$/
const NUMBER = /-?(?:\d+(?:\.\d*)?|\.\d+)/g
const SEGMENT = /([MLHVCZ])([^MLHVCZ]*)/g
const ROUNDING_SLACK = 1e-6

/** Values of t in (0, 1) where one axis of a cubic has a turning point. */
function cubicTurns(p0, p1, p2, p3) {
  // Derivative / 3: a t^2 + b t + c
  const a = -p0 + 3 * p1 - 3 * p2 + p3
  const b = 2 * (p0 - 2 * p1 + p2)
  const c = p1 - p0
  const roots = []
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      roots.push(-c / b)
    }
  }
  else {
    const disc = b * b - 4 * a * c
    if (disc >= 0) {
      const sq = Math.sqrt(disc)
      roots.push((-b + sq) / (2 * a), (-b - sq) / (2 * a))
    }
  }
  return roots.filter(t => t > 0 && t < 1)
}

function cubicAt(p0, p1, p2, p3, t) {
  const u = 1 - t
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3
}

/** Every point that bounds a path: segment ends plus cubic extrema. */
function pathPoints(d, fail) {
  const points = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  for (const [, command, args] of d.matchAll(SEGMENT)) {
    const n = (args.match(NUMBER) ?? []).map(Number)
    const take = (size) => {
      if (n.length === 0 || n.length % size !== 0) {
        fail(`path command ${command} has ${n.length} numbers`)
      }
      const groups = []
      for (let i = 0; i < n.length; i += size) {
        groups.push(n.slice(i, i + size))
      }
      return groups
    }
    if (command === 'Z') {
      x = startX
      y = startY
      continue
    }
    if (command === 'H' || command === 'V') {
      for (const [v] of take(1)) {
        if (command === 'H') {
          x = v
        }
        else {
          y = v
        }
        points.push([x, y])
      }
      continue
    }
    if (command === 'C') {
      for (const [x1, y1, x2, y2, x3, y3] of take(6)) {
        for (const t of [...cubicTurns(x, x1, x2, x3), ...cubicTurns(y, y1, y2, y3)]) {
          points.push([cubicAt(x, x1, x2, x3, t), cubicAt(y, y1, y2, y3, t)])
        }
        x = x3
        y = y3
        points.push([x, y])
      }
      continue
    }
    // M and L; pairs after an M's first are implicit linetos.
    take(2).forEach(([px, py], i) => {
      x = px
      y = py
      if (command === 'M' && i === 0) {
        startX = x
        startY = y
      }
      points.push([x, y])
    })
  }
  return points
}

/** Half the stroke that paints, given the stroke and width inherited from groups. */
function halfStroke(style) {
  if (style.stroke === undefined || style.stroke === 'none') {
    return 0
  }
  return (style.strokeWidth ?? 1) / 2
}

/**
 * @param {Pick<PatchArt, 'nodes'>} art
 * @param {string} [file] used in error messages
 * @returns {PatchBounds} the box, rounded outward to 0.1
 */
export function artBounds(art, file = 'art') {
  const fail = (message) => {
    throw new Error(`patch-bounds: ${file}: ${message}`)
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = (x0, y0, x1, y1) => {
    minX = Math.min(minX, x0)
    minY = Math.min(minY, y0)
    maxX = Math.max(maxX, x1)
    maxY = Math.max(maxY, y1)
  }

  const visit = (nodes, inherited) => {
    for (const node of nodes) {
      if (node.id !== undefined && LOADER_ONLY.test(trackIdFor(node.id))) {
        continue
      }
      if (node.props.transform !== undefined) {
        fail(`cannot measure transformed geometry (${node.id ?? node.type})`)
      }
      const style = {
        stroke: node.props.stroke ?? inherited.stroke,
        strokeWidth: node.props.strokeWidth ?? inherited.strokeWidth,
      }
      const h = halfStroke(style)
      const { props } = node
      if (node.type === 'g') {
        visit(node.children ?? [], style)
      }
      else if (node.type === 'circle') {
        const r = Number(props.r)
        add(props.cx - r - h, props.cy - r - h, props.cx + r + h, props.cy + r + h)
      }
      else if (node.type === 'ellipse') {
        add(props.cx - props.rx - h, props.cy - props.ry - h, props.cx + props.rx + h, props.cy + props.ry + h)
      }
      else {
        for (const [x, y] of pathPoints(String(props.d), fail)) {
          add(x - h, y - h, x + h, y + h)
        }
      }
    }
  }
  visit(art.nodes, {})

  if (!Number.isFinite(minX)) {
    fail('no visible geometry to measure')
  }
  const down = v => Math.floor(v * 10 + ROUNDING_SLACK) / 10
  const up = v => Math.ceil(v * 10 - ROUNDING_SLACK) / 10
  const x = down(minX)
  const y = down(minY)
  const tidy = v => Number(v.toFixed(1)) + 0
  return { x: tidy(x), y: tidy(y), width: tidy(up(maxX) - x), height: tidy(up(maxY) - y) }
}
