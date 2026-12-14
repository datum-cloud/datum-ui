// Plain-data description of the Patch character art. Produced by
// scripts/gen-patch.mjs into patch.gen.ts and rendered by the web and native
// UIs; no React, DOM or React Native here.

export type PatchNodeType = 'path' | 'ellipse' | 'circle' | 'g'

export type PatchNodeProps = Readonly<Record<string, string | number>>

export interface PatchNode {
  readonly type: PatchNodeType
  /** Part id from the source; loaders only. */
  readonly id?: string
  /** Local mask name, resolved to a unique id by renderers. */
  readonly mask?: string
  /** camelCase props, valid in React DOM and react-native-svg. */
  readonly props: PatchNodeProps
  readonly children?: readonly PatchNode[]
}

export interface PatchMask {
  readonly name: string
  readonly props: PatchNodeProps
  readonly children: readonly PatchNode[]
}

/** A box in the art's viewBox units. */
export interface PatchBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PatchArt {
  readonly width: number
  readonly height: number
  /**
   * Tight box of the figure's visible geometry (stroke included), without
   * loader-only parts (shadow, thinking dots, sleep z's). Crop to it to size
   * Patch by body rather than by canvas.
   */
  readonly bounds: PatchBounds
  readonly nodes: readonly PatchNode[]
  readonly masks: readonly PatchMask[]
}

/** A property a loader track animates, about the track's pivot. */
export type PatchMotionProp = 'translateX' | 'translateY' | 'rotate' | 'scaleX' | 'scaleY' | 'opacity'

/** cubic-bezier(x1, y1, x2, y2) control points. */
export type PatchEase = readonly [number, number, number, number]

export interface PatchKeyframe {
  /** Normalised time in the cycle, 0..1. */
  readonly t: number
  readonly v: number
  /** Easing of the segment that starts here; `null` means linear. */
  readonly ease: PatchEase | null
}

export interface PatchMotionTrack {
  /** Absolute pivot in the art's viewBox (CSS transform-origin). */
  readonly pivot: readonly [number, number]
  /** Seconds per cycle. */
  readonly duration: number
  /** Seconds; negative starts the cycle part-way through. */
  readonly delay: number
  readonly props: Readonly<Partial<Record<PatchMotionProp, readonly PatchKeyframe[]>>>
}

/**
 * Loader art: geometry plus one motion track per animated part id. Parts
 * split for z-order (`armL-2`) share the base id's track; see `trackIdFor`.
 * Transform order per part: translate, rotate, scale, about the pivot.
 */
export interface PatchLoaderArt extends PatchArt {
  readonly tracks: Readonly<Record<string, PatchMotionTrack>>
}
