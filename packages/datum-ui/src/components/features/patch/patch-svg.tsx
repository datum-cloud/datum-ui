import type { PatchArt } from '@datum-cloud/datum-ui-assistant-core'
import type { CSSProperties, ReactElement } from 'react'
import type { PatchPartRenderer } from './render-nodes'
import { useId } from 'react'
import { cn } from '../../../utils/cn'
import { createMaskIds, renderPatchMasks, renderPatchNodes } from './render-nodes'

export interface PatchProps {
  className?: string
  /** Accessible name. Without it the figure is decorative (`aria-hidden`). */
  title?: string
}

interface PatchSvgProps extends PatchProps {
  art: PatchArt
  /** Loaders only: renders animated parts. */
  renderPart?: PatchPartRenderer
  /**
   * Crop the view box to the figure (`art.bounds`) instead of the canvas, so
   * the body fills the box. Overflow stays visible: loader-only parts such as
   * the thinking dots and shadow still draw outside it.
   */
  cropToBounds?: boolean
  style?: CSSProperties
}

const VISIBLE_OVERFLOW: CSSProperties = { overflow: 'visible' }

export function PatchSvg({ art, className, title, renderPart, cropToBounds = false, style }: PatchSvgProps): ReactElement {
  const instanceId = useId()
  const maskIds = createMaskIds(instanceId)
  const titleId = `${instanceId}-title`
  const a11y = title
    ? { 'role': 'img' as const, 'aria-labelledby': titleId }
    : { 'aria-hidden': true as const }
  const { x, y, width, height } = cropToBounds ? art.bounds : { x: 0, y: 0, width: art.width, height: art.height }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${x} ${y} ${width} ${height}`}
      fill="none"
      className={cn(className)}
      style={cropToBounds ? { ...VISIBLE_OVERFLOW, ...style } : style}
      {...a11y}
    >
      {title && <title id={titleId}>{title}</title>}
      {art.masks.length > 0 && <defs>{renderPatchMasks(art.masks, maskIds)}</defs>}
      {renderPatchNodes(art.nodes, maskIds, renderPart)}
    </svg>
  )
}
