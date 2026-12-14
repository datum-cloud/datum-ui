import type { PatchMask, PatchNode } from '@datum-cloud/datum-ui-assistant-core'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import { createElement } from 'react'
import { Circle, Ellipse, G, Mask, Path } from 'react-native-svg'

/** Resolves a local mask name to the id used by this instance. */
export type MaskIds = (name: string) => string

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

// One loose prop type across the four react-native-svg shapes.
export const SVG_ELEMENTS: Readonly<Record<PatchNode['type'], ComponentType<Record<string, unknown>>>> = {
  path: Path as ComponentType<Record<string, unknown>>,
  ellipse: Ellipse as ComponentType<Record<string, unknown>>,
  circle: Circle as ComponentType<Record<string, unknown>>,
  g: G as ComponentType<Record<string, unknown>>,
}

/**
 * A `useId()` value as an id react-native-svg can resolve from `url(#…)`:
 * React's ids carry punctuation (`«r0»`, `_r_0_`, `:r0:`), so anything
 * outside `[A-Za-z0-9_-]` is dropped. The digits that make ids unique stay.
 */
export function maskIdsFor(instanceId: string): MaskIds {
  const safe = instanceId.replace(/[^\w-]/g, '')
  return name => `patch${safe}-${name}`
}

function renderNode(node: PatchNode, key: number, maskIds: MaskIds, renderPart?: PatchPartRenderer): ReactElement {
  // `node.id` is a source part id, deliberately never emitted as an SVG id.
  const props: Record<string, unknown> = { ...node.props }
  if (node.mask)
    props.mask = `url(#${maskIds(node.mask)})`
  const children = node.children && renderNodes(node.children, maskIds, renderPart)
  const part = node.id !== undefined && renderPart?.({ ...node, id: node.id }, key, props, children)
  return part || createElement(SVG_ELEMENTS[node.type], { key, ...props }, children)
}

export function renderNodes(nodes: readonly PatchNode[], maskIds: MaskIds, renderPart?: PatchPartRenderer): ReactElement[] {
  return nodes.map((node, i) => renderNode(node, i, maskIds, renderPart))
}

export function renderMasks(masks: readonly PatchMask[], maskIds: MaskIds): ReactElement[] {
  return masks.map(mask => (
    <Mask key={mask.name} id={maskIds(mask.name)} {...mask.props}>
      {renderNodes(mask.children, maskIds)}
    </Mask>
  ))
}
