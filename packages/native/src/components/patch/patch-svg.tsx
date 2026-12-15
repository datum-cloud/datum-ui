import type { PatchArt } from '@datum-cloud/datum-ui-assistant-core'
import type { ReactElement } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import type { PatchPartRenderer } from './render-nodes'
import { useId } from 'react'
import Svg, { Defs } from 'react-native-svg'
import { maskIdsFor, renderMasks, renderNodes } from './render-nodes'

export interface PatchProps {
  /** Rendered height in px; the width follows the art's aspect ratio. */
  size?: number
  style?: StyleProp<ViewStyle>
  testID?: string
}

interface PatchSvgProps extends PatchProps {
  art: PatchArt
  size: number
  /** Loaders only: renders animated parts. */
  renderPart?: PatchPartRenderer
}

/** Decorative Patch art, sized by height and hidden from accessibility. */
export function PatchSvg({ art, size, style, testID, renderPart }: PatchSvgProps): ReactElement {
  const instanceId = useId()
  const maskIds = maskIdsFor(instanceId)
  return (
    <Svg
      testID={testID}
      width={Math.round((size * art.width) / art.height)}
      height={size}
      viewBox={`0 0 ${art.width} ${art.height}`}
      fill="none"
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {art.masks.length > 0 && <Defs>{renderMasks(art.masks, maskIds)}</Defs>}
      {renderNodes(art.nodes, maskIds, renderPart)}
    </Svg>
  )
}
