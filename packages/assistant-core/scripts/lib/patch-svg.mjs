/**
 * Strict, dependency-free parser for the design-delivered Patch SVGs.
 *
 * It accepts only what the renderers can reproduce faithfully and throws
 * (naming the file) on anything else, so unsupported art fails the build
 * instead of rendering wrong.
 *
 * @typedef {import('../../src/patch-types').PatchArt} PatchArt
 */

const SHAPES = new Set(['path', 'ellipse', 'circle'])

const COMMON = ['id', 'mask', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule']
const ALLOWED = {
  svg: new Set(['xmlns', 'viewBox', 'fill']),
  defs: new Set([]),
  g: new Set(COMMON),
  path: new Set([...COMMON, 'd']),
  ellipse: new Set([...COMMON, 'cx', 'cy', 'rx', 'ry']),
  circle: new Set([...COMMON, 'cx', 'cy', 'r']),
  mask: new Set(['id', 'style', 'maskUnits', 'x', 'y', 'width', 'height']),
}

/**
 * Loader SVGs animate themselves with CSS. Motion comes from motion.json
 * instead, so in loader mode the CSS hooks are accepted and dropped.
 */
const LOADER_DROPPED = {
  svg: new Set(['role', 'aria-label']),
  g: new Set(['class']),
  path: new Set(['class']),
  ellipse: new Set(['class']),
  circle: new Set(['class']),
}

const NUMERIC = new Set(['cx', 'cy', 'rx', 'ry', 'r', 'x', 'y', 'width', 'height', 'stroke-width', 'stroke-miterlimit', 'opacity', 'fill-opacity', 'stroke-opacity'])
const COLOR_ATTRS = new Set(['fill', 'stroke'])
const PATH_DATA = /^[MLHVCZ\d\s.,-]+$/
const NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/
const TAG = /<(\/?)([a-z][\w:-]*)((?:\s+[^\s=>/]+\s*=\s*"[^"]*")*)\s*(\/?)>/gy
const ATTR = /([^\s=]+)\s*=\s*"([^"]*)"/g

/** `'on-fire'` -> `'patchOnFire'`. */
export function poseExportName(fileBase) {
  return `patch${fileBase
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')}`
}

const camelCase = name => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())

/**
 * @param {string} svg
 * @param {string} file used in error messages
 * @param {{ kind?: 'pose' | 'loader' }} [options] `kind: 'loader'` also accepts
 *   and drops the loaders' `<style>` block, `class` attributes and the root
 *   `role`/`aria-label`; poses keep rejecting them.
 * @returns {PatchArt} the parsed art
 */
export function parsePatchSvg(svg, file, options = {}) {
  const loader = options.kind === 'loader'
  const fail = (message) => {
    throw new Error(`patch-svg: ${file}: ${message}`)
  }

  const parseAttrs = (element, raw) => {
    const attrs = {}
    for (const match of raw.matchAll(ATTR)) {
      const [, name, value] = match
      if (loader && LOADER_DROPPED[element]?.has(name)) {
        continue
      }
      if (!ALLOWED[element].has(name)) {
        fail(`unsupported attribute "${name}" on <${element}>`)
      }
      if (name in attrs) {
        fail(`duplicate attribute "${name}" on <${element}>`)
      }
      attrs[name] = value
    }
    return attrs
  }

  const normaliseColor = (name, value) => {
    if (value === 'none') {
      return 'none'
    }
    if (value === 'white') {
      return '#FFFFFF'
    }
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      return value.toUpperCase()
    }
    return fail(`unsupported ${name} "${value}" (expected #RRGGBB, white or none)`)
  }

  const normaliseValue = (element, name, value) => {
    if (COLOR_ATTRS.has(name)) {
      return normaliseColor(name, value)
    }
    if (NUMERIC.has(name)) {
      if (!NUMBER.test(value)) {
        fail(`attribute "${name}" on <${element}> is not a number: "${value}"`)
      }
      return Number(value)
    }
    if (name === 'd' && !PATH_DATA.test(value)) {
      fail(`path data uses unsupported commands (only M L H V C Z): "${value.slice(0, 40)}"`)
    }
    return value
  }

  const toProps = (element, attrs, skip) => {
    const props = {}
    for (const [name, value] of Object.entries(attrs)) {
      if (!skip.includes(name)) {
        props[camelCase(name)] = normaliseValue(element, name, value)
      }
    }
    return props
  }

  const maskRef = (value) => {
    const match = /^url\(#([\w-]+)\)$/.exec(value)
    return match ? match[1] : fail(`unsupported mask reference "${value}"`)
  }

  const makeNode = (type, attrs) => {
    const node = { type }
    if (attrs.id !== undefined) {
      node.id = attrs.id
    }
    if (attrs.mask !== undefined) {
      node.mask = maskRef(attrs.mask)
    }
    node.props = toProps(type, attrs, ['id', 'mask'])
    return node
  }

  const root = { nodes: [], masks: [] }
  const used = new Set()
  /** Open containers: `{ element, node?, mask?, target }` where target collects children. */
  const stack = []
  let width
  let height
  let sawSvg = false
  let closedSvg = false

  const currentTarget = () => (stack.length > 0 ? stack[stack.length - 1].target : root.nodes)

  let pos = 0
  TAG.lastIndex = 0
  while (pos < svg.length) {
    const lt = svg.indexOf('<', pos)
    const text = svg.slice(pos, lt === -1 ? svg.length : lt)
    if (text.trim() !== '') {
      fail(`unexpected text "${text.trim().slice(0, 30)}"`)
    }
    if (lt === -1) {
      break
    }
    TAG.lastIndex = lt
    const match = TAG.exec(svg)
    if (!match) {
      fail(`unsupported or malformed markup near "${svg.slice(lt, lt + 40)}"`)
    }
    pos = TAG.lastIndex
    const [, closing, element, rawAttrs, selfClosing] = match

    if (loader && element === 'style' && !closing && rawAttrs === '' && !selfClosing) {
      if (stack.length !== 1 || stack[0].element !== 'svg') {
        fail('<style> must be a direct child of <svg>')
      }
      const end = svg.indexOf('</style>', pos)
      if (end === -1) {
        fail('unclosed <style>')
      }
      pos = end + '</style>'.length
      continue
    }
    if (!(element in ALLOWED)) {
      fail(`unsupported element <${element}>`)
    }
    if (closedSvg) {
      fail(`content after </svg>`)
    }

    if (closing) {
      const top = stack.pop()
      if (!top || top.element !== element) {
        fail(`unbalanced </${element}>`)
      }
      if (element === 'svg') {
        closedSvg = true
      }
      continue
    }

    const attrs = parseAttrs(element, rawAttrs)
    if (!sawSvg && element !== 'svg') {
      fail('first element must be <svg>')
    }

    if (element === 'svg') {
      if (sawSvg) {
        fail('nested <svg> is not supported')
      }
      sawSvg = true
      const box = /^0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)$/.exec(attrs.viewBox ?? '')
      if (!box) {
        fail(`viewBox must start "0 0" and have a width and height, got "${attrs.viewBox}"`)
      }
      width = Number(box[1])
      height = Number(box[2])
      stack.push({ element, target: root.nodes })
    }
    else if (element === 'defs') {
      if (stack.length !== 1 || stack[0].element !== 'svg') {
        fail('<defs> must be a direct child of <svg>')
      }
      stack.push({ element, target: [] })
    }
    else if (element === 'mask') {
      if (stack[stack.length - 1]?.element !== 'defs') {
        fail('<mask> must be inside <defs>')
      }
      if (!attrs.id) {
        fail('<mask> needs an id')
      }
      if (attrs.style !== undefined && attrs.style.replace(/\s|;/g, '') !== 'mask-type:luminance') {
        fail(`unsupported mask style "${attrs.style}" (only mask-type:luminance, the default)`)
      }
      const mask = { name: attrs.id, props: toProps('mask', attrs, ['id', 'style']), children: [] }
      if (root.masks.some(m => m.name === mask.name)) {
        fail(`duplicate mask "${mask.name}"`)
      }
      root.masks.push(mask)
      stack.push({ element, mask, target: mask.children })
    }
    else {
      if (stack[stack.length - 1].element === 'defs') {
        fail(`<${element}> is not allowed directly inside <defs>`)
      }
      const node = makeNode(element, attrs)
      if (node.mask) {
        used.add(node.mask)
      }
      if (SHAPES.has(element)) {
        if (!selfClosing) {
          fail(`<${element}> must be self-closing`)
        }
        currentTarget().push(node)
      }
      else {
        // <g>: children collected into a fresh array, attached when it closes
        const children = []
        const full = { ...node, children }
        currentTarget().push(full)
        if (selfClosing) {
          continue
        }
        stack.push({ element, target: children })
      }
      continue
    }

    if (selfClosing) {
      stack.pop()
      if (element === 'svg') {
        closedSvg = true
      }
    }
  }

  if (!sawSvg) {
    fail('no <svg> element')
  }
  if (stack.length > 0) {
    fail(`unbalanced <${stack[stack.length - 1].element}>`)
  }
  const names = new Set(root.masks.map(m => m.name))
  for (const name of used) {
    if (!names.has(name)) {
      fail(`mask "${name}" is referenced but not defined`)
    }
  }
  return { width, height, nodes: root.nodes, masks: root.masks }
}
