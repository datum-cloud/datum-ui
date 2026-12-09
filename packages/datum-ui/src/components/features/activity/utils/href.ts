/**
 * Whether an href is safe to render: `http:` / `https:`, protocol-relative,
 * root-relative, or relative (no scheme at all). Anything with another scheme
 * (`javascript:`, `data:`, `vbscript:`, …) is refused. Browsers ignore
 * leading whitespace and tabs or newlines inside a scheme, so those are
 * stripped before the check.
 */
export function isSafeHref(href: string | undefined | null): href is string {
  if (typeof href !== 'string')
    return false
  // Characters the URL parser drops: C0 controls and spaces at the ends,
  // tabs and newlines anywhere.
  let start = 0
  let end = href.length
  while (start < end && href.charCodeAt(start) <= 0x20)
    start++
  while (end > start && href.charCodeAt(end - 1) <= 0x20)
    end--
  const value = href.slice(start, end).replace(/[\t\n\r]/g, '')
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)
  if (!scheme)
    return true
  const name = scheme[1]!.toLowerCase()
  return name === 'http' || name === 'https'
}
