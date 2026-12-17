import type { PatchArt } from '@datum-cloud/datum-ui-assistant-core'
import { PatchSvg } from '../../patch/patch-svg'

interface PatchMarkProps {
  art: PatchArt
  /** Rendered height in px. */
  heightPx: number
  className?: string
}

/**
 * A Patch pose as a small inline mark: cropped to the figure, so the body
 * fills the box, with the width following the art's aspect ratio. Decorative.
 */
export function PatchMark({ art, heightPx, className }: PatchMarkProps) {
  return (
    <PatchSvg
      art={art}
      cropToBounds
      className={className}
      style={{ height: heightPx, width: (heightPx * art.bounds.width) / art.bounds.height }}
    />
  )
}
