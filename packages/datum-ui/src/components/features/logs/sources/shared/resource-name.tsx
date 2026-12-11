'use client'

import type { SourceLinkResolver, SourceResourceRef } from './types'
import { LogsLink } from '../../components/link'

/**
 * A resource as "Kind name" (or "resource name"): the kind quiet, the name
 * in the foreground, linked when `resolveLink` returns an href.
 */
export function ResourceName({
  resource,
  resolveLink,
  type,
}: {
  resource: SourceResourceRef
  resolveLink?: SourceLinkResolver
  /** What to print before the name. Default the kind, else the plural resource. */
  type?: string
}) {
  const prefix = type ?? resource.kind ?? resource.resource
  const name = resource.name
  const href = name ? resolveLink?.(resource) : undefined
  const title = [prefix, resource.namespace ? `${resource.namespace}/${name ?? ''}` : name].filter(Boolean).join(' ')
  return (
    <span className="min-w-0 truncate" title={title}>
      {prefix && <span className="text-muted-foreground">{`${prefix} `}</span>}
      {name
        ? href
          ? <LogsLink href={href}>{name}</LogsLink>
          : <span className="text-foreground">{name}</span>
        : <span className="text-muted-foreground">—</span>}
    </span>
  )
}
