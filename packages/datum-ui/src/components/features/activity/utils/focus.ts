/**
 * Keeping keyboard focus on the page when the focused control goes away (a
 * removed filter chip, the Live switch once the stream is refused): focus
 * moves to a neighbour instead of dropping to `<body>`.
 */

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * The first focusable element after `from` within `scope`, else the last
 * one before it. `from` and anything inside it are skipped, as is anything
 * inert or hidden from assistive technology (an exiting chip, say).
 */
export function focusableNeighbour(from: Element, scope: ParentNode): HTMLElement | null {
  const candidates = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter(el => !from.contains(el) && !el.closest('[inert], [aria-hidden="true"]'))
  const after = candidates.find(el => from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
  if (after)
    return after
  return candidates.filter(el => from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).at(-1) ?? null
}

/** The toolbar's Filter button, when the toolbar has one. */
export function filterButtonIn(scope: ParentNode | null | undefined): HTMLElement | null {
  return scope?.querySelector<HTMLElement>('[data-slot="activity-filters"] [data-slot="filter-builder-trigger"]') ?? null
}
