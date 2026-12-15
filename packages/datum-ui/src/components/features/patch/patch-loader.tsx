import type { PatchLoaderArt } from '@datum-cloud/datum-ui-assistant-core'
import type { ComponentType, CSSProperties, ReactElement } from 'react'
import type { LoaderMotion, SettleMotion } from './loader-motion'
import type { PatchPartRenderer } from './render-nodes'
import {
  patchLoaderBlissful,
  patchLoaderCurious,
  patchLoaderSleeping,
  trackIdFor,
} from '@datum-cloud/datum-ui-assistant-core'
import { motion } from 'motion/react'
import { createElement, useMemo } from 'react'
import { cn } from '../../../utils/cn'
import { useLoaderAnimates } from './loader-hooks'
import { loaderMotion, restAttributes, settleMotion } from './loader-motion'
import { PatchSvg } from './patch-svg'

export interface PatchLoaderProps {
  className?: string
  /** Accessible name of the status. */
  label?: string
}

/** Internal options; not part of the public `./patch` API. */
interface PatchLoaderInternalProps extends PatchLoaderProps {
  art: PatchLoaderArt
  /** Crop to `art.bounds` (see `PatchSvg`). */
  cropToBounds?: boolean
  /** Style for the svg, e.g. an exact size; replaces the default fit-the-box classes. */
  svgStyle?: CSSProperties
  /** Animated but announces nothing: `aria-hidden`, no status role. */
  decorative?: boolean
  /** Ease every part to its rest frame once instead of looping (see `settleMotion`). */
  settling?: boolean
}

export function PatchLoader({
  art,
  className,
  label = 'Loading',
  cropToBounds = false,
  svgStyle,
  decorative = false,
  settling = false,
}: PatchLoaderInternalProps): ReactElement {
  const animates = useLoaderAnimates()
  const renderPart = useMemo<PatchPartRenderer>(() => {
    const motions: Record<string, LoaderMotion | SettleMotion> = {}
    return (node, key, props, children) => {
      const trackId = trackIdFor(node.id)
      const track = art.tracks[trackId]
      if (track === undefined)
        return null
      if (!animates)
        return createElement(node.type, { key, ...props, ...restAttributes(track) }, children)
      motions[trackId] ??= settling ? settleMotion(track, trackId) : loaderMotion(track)
      // One loose prop type across the four motion SVG components.
      const Part = motion[node.type] as ComponentType<Record<string, unknown>>
      return createElement(Part, { key, ...props, ...motions[trackId] }, children)
    }
  }, [art, animates, settling])
  const a11y = decorative
    ? { 'aria-hidden': true as const }
    : { 'role': 'status' as const, 'aria-label': label }
  return (
    // Centred, so a loader in a fixed box sits where a pose in that box would.
    <span {...a11y} className={cn('inline-flex items-center justify-center', className)}>
      <PatchSvg
        art={art}
        className={svgStyle ? undefined : 'h-full w-auto max-w-full'}
        renderPart={renderPart}
        cropToBounds={cropToBounds}
        style={svgStyle}
      />
    </span>
  )
}

export function PatchLoaderBlissful(props: PatchLoaderProps) {
  return <PatchLoader art={patchLoaderBlissful} {...props} />
}

export function PatchLoaderCurious(props: PatchLoaderProps) {
  return <PatchLoader art={patchLoaderCurious} {...props} />
}

export function PatchLoaderSleeping(props: PatchLoaderProps) {
  return <PatchLoader art={patchLoaderSleeping} {...props} />
}
