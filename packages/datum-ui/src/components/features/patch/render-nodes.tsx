import type { PatchMask, PatchNode } from '@datum-cloud/datum-ui-assistant-core'
import type { ReactElement, ReactNode } from 'react'
import { createElement } from 'react'

/** Resolves a local mask name to the DOM id used by this instance. */
export type PatchMaskIds = (name: string) => string

/**
 * Optional hook for nodes that carry a part id (loaders). Returns the element
 * to render in place of the plain one, or `null` to render it plainly.
 * `props` already has the mask resolved; `children` are already rendered, so
 * a wrapped part keeps its children nested inside it.
 */
export type PatchPartRenderer = (
  node: PatchNode & { id: string },
  key: number,
  props: Record<string, unknown>,
  children: ReactNode,
) => ReactElement | null

export function createMaskIds(instanceId: string): PatchMaskIds {
  return name => `${instanceId}-${name}`
}

function renderNode(node: PatchNode, key: number, maskIds: PatchMaskIds, renderPart?: PatchPartRenderer): ReactElement {
  // `node.id` is a source part id, deliberately never emitted as a DOM id.
  const props: Record<string, unknown> = { ...node.props }
  if (node.mask)
    props.mask = `url(#${maskIds(node.mask)})`
  const children = node.children && renderPatchNodes(node.children, maskIds, renderPart)
  const part = node.id !== undefined && renderPart?.({ ...node, id: node.id }, key, props, children)
  return part || createElement(node.type, { key, ...props }, children)
}

/** Renders art nodes as React SVG elements; shared by poses and loaders. */
export function renderPatchNodes(
  nodes: readonly PatchNode[],
  maskIds: PatchMaskIds,
  renderPart?: PatchPartRenderer,
): ReactNode[] {
  return nodes.map((node, i) => renderNode(node, i, maskIds, renderPart))
}

export function renderPatchMasks(masks: readonly PatchMask[], maskIds: PatchMaskIds): ReactNode[] {
  return masks.map(mask => (
    <mask key={mask.name} id={maskIds(mask.name)} {...mask.props}>
      {renderPatchNodes(mask.children, maskIds)}
    </mask>
  ))
}
