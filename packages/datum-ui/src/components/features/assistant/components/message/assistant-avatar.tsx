import type { CSSProperties } from 'react'
import { patchCurious, patchLoaderCurious } from '@datum-cloud/datum-ui-assistant-core'
import { useEffect, useState } from 'react'
import { cn } from '../../../../../utils/cn'
import { useLoaderAnimates } from '../../../patch/loader-hooks'
import { SETTLE_SECONDS } from '../../../patch/loader-motion'
import { PatchLoader } from '../../../patch/patch-loader'
import { PatchSvg } from '../../../patch/patch-svg'
import { AVATAR_BODY_PX, FIRST_LINE_CLASSES } from './avatar-layout'

const SETTLE_MS = SETTLE_SECONDS * 1000

/**
 * Pose and loader are the same body at different offsets on their canvases.
 * Each is cropped to its own bounds (equal in size) and drawn at one size, so
 * swapping them never moves the figure. Width follows the bounds.
 */
const FIGURE_STYLE: CSSProperties = {
  height: AVATAR_BODY_PX,
  width: (AVATAR_BODY_PX * patchCurious.bounds.width) / patchCurious.bounds.height,
}

/**
 * True for the 200 ms after `active` turns off while the loader animates,
 * the time the loader takes to ease to its rest frame.
 */
function useSettling(active: boolean, animates: boolean): boolean {
  const [settling, setSettling] = useState(false)
  const [wasActive, setWasActive] = useState(active)
  if (wasActive !== active) {
    setWasActive(active)
    setSettling(!active && animates)
  }
  useEffect(() => {
    if (!settling)
      return
    const timer = setTimeout(setSettling, SETTLE_MS, false)
    return () => clearTimeout(timer)
  }, [settling])
  return settling && animates
}

interface AssistantAvatarProps {
  /** The turn is streaming: Patch animates, before, during and between words. */
  streaming?: boolean
  /** No text yet: the loader is the turn's "Thinking" status. */
  waiting?: boolean
}

/**
 * The assistant's mark beside each compact turn: Curious Patch, animated for
 * as long as the turn streams, easing back to the static pose when it ends.
 *
 * The slot is one first-line tall and centres the figure, so Patch's body
 * centres on the first line of text; the figure overflows the slot (it is
 * taller than a line), and its dots and shadow overflow the figure.
 *
 * Only a wait with no text yet is announced (a status). Once text streams,
 * the animation is decorative, so nothing re-announces mid-reply.
 */
export function AssistantAvatar({ streaming = false, waiting = false }: AssistantAvatarProps) {
  const animates = useLoaderAnimates()
  const settling = useSettling(streaming, animates)
  const announces = streaming && waiting
  const state = streaming ? 'loading' : settling ? 'settling' : 'idle'
  return (
    <span
      aria-hidden={announces ? undefined : true}
      data-slot="assistant-avatar"
      data-state={state}
      className={cn(
        'flex h-[1lh] w-7 shrink-0 items-center justify-center overflow-visible',
        FIRST_LINE_CLASSES,
      )}
    >
      {state === 'idle'
        ? <PatchSvg art={patchCurious} cropToBounds className="shrink-0" style={FIGURE_STYLE} />
        : (
            <PatchLoader
              art={patchLoaderCurious}
              label="Thinking"
              decorative={!announces}
              settling={settling}
              cropToBounds
              className="shrink-0"
              svgStyle={FIGURE_STYLE}
            />
          )}
    </span>
  )
}
