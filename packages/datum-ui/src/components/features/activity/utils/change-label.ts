/**
 * Human labels for field-change paths, so a detail view can show values
 * without the raw path ("spec.rules[0].matches[0].path.value" → "Path").
 *
 * Rule: split the path into segments (dots and [brackets]); drop index
 * segments (`0`, `1`…); take the last remaining segment, skipping generic
 * leaves (`value`, `name`, `key`, …) when there is anything before them;
 * then humanise it: camelCase / snake_case / kebab-case → words, first word
 * capitalised, common acronyms upper-cased ("certificateRef" →
 * "Certificate ref", "fqdn" → "FQDN"). Segments that are themselves
 * qualified keys (contain "/" or ".", e.g. label keys) are returned as-is.
 */

const GENERIC_LEAVES = new Set(['value', 'name', 'key', 'values', 'items', 'data', 'spec'])

const ACRONYMS = new Set([
  'api',
  'cidr',
  'cpu',
  'crt',
  'dns',
  'fqdn',
  'http',
  'https',
  'id',
  'ip',
  'tcp',
  'tls',
  'ttl',
  'txt',
  'udp',
  'uid',
  'uri',
  'url',
])

/** Path segments: `a.b[0]["x.y/z"].c` → ['a', 'b', '0', 'x.y/z', 'c']. */
export function pathSegments(path: string): string[] {
  const out: string[] = []
  const re = /\[([^\]]*)\]|([^.[\]]+)/g
  for (const m of path.matchAll(re)) {
    let seg = (m[1] ?? m[2] ?? '').trim()
    // A quoted key inside brackets: ["x.y/z"] or ['x.y/z'].
    if (m[1] !== undefined && seg.length >= 2 && (seg[0] === '"' || seg[0] === '\'') && seg.at(-1) === seg[0])
      seg = seg.slice(1, -1)
    if (seg !== '')
      out.push(seg)
  }
  return out
}

/** "certificateRef" → "Certificate ref"; "max_surge" → "Max surge". */
export function humanize(segment: string): string {
  if (/[/.]/.test(segment))
    return segment
  const words = segment
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())
  if (words.length === 0)
    return segment
  return words
    .map((w, i) => ACRONYMS.has(w) ? w.toUpperCase() : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)
    .join(' ')
}

/** Short label for a change's field path. */
export function changeLabel(path: string): string {
  const segments = pathSegments(path).filter(s => !/^\d+$/.test(s))
  if (segments.length === 0)
    return path || 'Value'
  let i = segments.length - 1
  while (i > 0 && GENERIC_LEAVES.has(segments[i]!.toLowerCase()))
    i--
  return humanize(segments[i]!)
}
