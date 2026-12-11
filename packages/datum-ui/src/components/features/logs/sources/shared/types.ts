import type { ActivityRequestOptions } from '../../../activity/types'

export type { ActivityRequestOptions as SourceRequestOptions }

/** Distinct values of a field, with counts (facet queries). */
export interface SourceFacetValue {
  value: string
  count: number
}

/** Facet values keyed by field path. */
export type SourceFacetsResult = Record<string, SourceFacetValue[]>

/**
 * A resource a row mentions: an event's involved or related object, or an
 * audit event's `objectRef`. Events carry `kind` and `apiVersion`; audit
 * events carry `resource` (plural) and `apiGroup`.
 */
export interface SourceResourceRef {
  apiGroup?: string
  apiVersion?: string
  kind?: string
  /** Plural resource name (`secrets`), audit events only. */
  resource?: string
  subresource?: string
  name?: string
  namespace?: string
  uid?: string
}

/**
 * Where a resource mention links: an href (rendered through Root's
 * `linkComponent`, checked like any `Logs.Link`), or nothing for plain text.
 */
export type SourceLinkResolver = (ref: SourceResourceRef) => string | null | undefined
