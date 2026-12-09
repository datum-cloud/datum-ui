/**
 * Meta-line parts for a resource, never empty: missing or blank kind, name
 * or namespace are left out, so a row never renders "Kind ·  · ns/x".
 */
import type { ResourceRef } from '../types'

export interface ResourceMetaPart {
  key: 'kind' | 'name' | 'namespace'
  text: string
}

export function resourceMetaParts(resource: Partial<ResourceRef> | undefined): ResourceMetaPart[] {
  if (!resource)
    return []
  const parts: ResourceMetaPart[] = []
  const kind = resource.kind?.trim()
  const name = resource.name?.trim()
  const namespace = resource.namespace?.trim()
  if (kind)
    parts.push({ key: 'kind', text: kind })
  if (name)
    parts.push({ key: 'name', text: name })
  if (namespace)
    parts.push({ key: 'namespace', text: `ns/${namespace}` })
  return parts
}

/** "Kind name", skipping blanks; "Unknown resource" when both are missing. */
export function resourceTitle(resource: Partial<ResourceRef> | undefined): string {
  const text = [resource?.kind?.trim(), resource?.name?.trim()].filter(Boolean).join(' ')
  return text || 'Unknown resource'
}
