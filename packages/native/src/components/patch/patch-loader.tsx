import type { PatchLoaderArt, PatchMotionTrack, PatchNode } from '@datum-cloud/datum-ui-assistant-core'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import type { FrameInfo, SharedValue } from 'react-native-reanimated'
import type { PatchMotionValues } from './loader-motion'
import type { PatchPartRenderer } from './render-nodes'
import {
  patchLoaderBlissful,
  patchLoaderCurious,
  patchLoaderSleeping,
  restValues,
  trackIdFor,
} from '@datum-cloud/datum-ui-assistant-core'
import { createElement, useCallback } from 'react'
import { View } from 'react-native'
import Animated, { useAnimatedProps, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated'
import { pivotMatrix, sampleTrack, trackPhase } from './loader-motion'
import { PatchSvg } from './patch-svg'
import { SVG_ELEMENTS } from './render-nodes'

export interface PatchLoaderProps {
  /** Rendered height in px; the width follows the art's aspect ratio. */
  size?: number
  /** Accessible name of the progress indicator. */
  label?: string
  style?: StyleProp<ViewStyle>
  testID?: string
}

const SIZE = 48

type Loose = ComponentType<Record<string, unknown>>

// Animated twins of the four shapes. A tracked part animates its own element
// (not a wrapper), so an animated opacity replaces the art's static one as
// on web. react-native-svg takes the transform as `matrix` on the native side.
const ANIMATED: Readonly<Record<PatchNode['type'], Loose>> = {
  path: /* @__PURE__ */ Animated.createAnimatedComponent(SVG_ELEMENTS.path) as Loose,
  ellipse: /* @__PURE__ */ Animated.createAnimatedComponent(SVG_ELEMENTS.ellipse) as Loose,
  circle: /* @__PURE__ */ Animated.createAnimatedComponent(SVG_ELEMENTS.circle) as Loose,
  g: /* @__PURE__ */ Animated.createAnimatedComponent(SVG_ELEMENTS.g) as Loose,
}

function isIdentity(v: PatchMotionValues): boolean {
  return v.translateX === 0 && v.translateY === 0 && v.rotate === 0 && v.scaleX === 1 && v.scaleY === 1
}

/**
 * A frame as static props: the matrix about the pivot when the part moves,
 * and the opacity when the track animates it. `transform` takes the
 * column-major matrix, which react-native-svg passes to native as `matrix`.
 */
function frameProps(values: PatchMotionValues, track: PatchMotionTrack): Record<string, unknown> {
  return {
    ...(isIdentity(values) ? {} : { transform: pivotMatrix(values, track.pivot) }),
    ...(track.props.opacity === undefined ? {} : { opacity: values.opacity }),
  }
}

interface AnimatedPartProps {
  type: PatchNode['type']
  track: PatchMotionTrack
  /** The loader's clock, in ms. */
  elapsed: SharedValue<number>
  elementProps: Record<string, unknown>
  children: ReactNode
}

/** A tracked part, sampling its track from the loader's clock on every frame. */
function AnimatedPart({ type, track, elapsed, elementProps, children }: AnimatedPartProps): ReactElement {
  const animatesOpacity = track.props.opacity !== undefined
  const animatedProps = useAnimatedProps(() => {
    const values = sampleTrack(track, trackPhase(track, elapsed.value))
    const matrix = pivotMatrix(values, track.pivot)
    return animatesOpacity ? { matrix, opacity: values.opacity } : { matrix }
  })
  const first = sampleTrack(track, trackPhase(track, 0))
  return createElement(ANIMATED[type], { ...elementProps, ...frameProps(first, track), animatedProps }, children)
}

interface LoaderArtProps {
  art: PatchLoaderArt
  size: number
}

/**
 * Every part of one loader runs off a single clock (`useFrameCallback`), so
 * parts never drift apart and each cycle lasts exactly the track's duration.
 * The hook unregisters the callback on unmount.
 */
function AnimatedLoaderArt({ art, size }: LoaderArtProps): ReactElement {
  const elapsed = useSharedValue(0)
  const tick = useCallback((frame: FrameInfo) => {
    'worklet'
    elapsed.value = frame.timeSinceFirstFrame
  }, [elapsed])
  useFrameCallback(tick)
  const renderPart = useCallback<PatchPartRenderer>((node, key, props, children) => {
    const track = art.tracks[trackIdFor(node.id)]
    if (track === undefined)
      return null
    return <AnimatedPart key={key} type={node.type} track={track} elapsed={elapsed} elementProps={props}>{children}</AnimatedPart>
  }, [art, elapsed])
  return <PatchSvg art={art} size={size} renderPart={renderPart} />
}

/** Reduced motion: the rest frame (every track at `t = 0`), no clock. */
function StaticLoaderArt({ art, size }: LoaderArtProps): ReactElement {
  const renderPart = useCallback<PatchPartRenderer>((node, key, props, children) => {
    const track = art.tracks[trackIdFor(node.id)]
    if (track === undefined)
      return null
    return createElement(SVG_ELEMENTS[node.type], { key, ...props, ...frameProps(restValues(track), track) }, children)
  }, [art])
  return <PatchSvg art={art} size={size} renderPart={renderPart} />
}

function PatchLoader({ art, size = SIZE, label = 'Loading', style, testID }: PatchLoaderProps & { art: PatchLoaderArt }): ReactElement {
  const reduced = useReducedMotion()
  return (
    <View testID={testID} style={style} accessibilityRole="progressbar" accessibilityLabel={label}>
      {reduced ? <StaticLoaderArt art={art} size={size} /> : <AnimatedLoaderArt art={art} size={size} />}
    </View>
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
