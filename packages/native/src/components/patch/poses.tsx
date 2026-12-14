import type { PatchProps } from './patch-svg'
import {
  patchBlissful,
  patchBookish,
  patchCelebratory,
  patchCurious,
  patchEncouraging,
  patchError,
  patchExplanatory,
  patchExploratory,
  patchHelpful,
  patchHowdy,
  patchLaughing,
  patchMagic,
  patchOnFire,
  patchSleeping,
  patchSporty,
  patchSuper,
  patchSurprised,
  patchWaving,
  patchWorried,
} from '@datum-cloud/datum-ui-assistant-core'
import { PatchSvg } from './patch-svg'

const SIZE = 64

export function PatchBlissful({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchBlissful} size={size} {...props} />
}

export function PatchBookish({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchBookish} size={size} {...props} />
}

export function PatchCelebratory({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchCelebratory} size={size} {...props} />
}

export function PatchCurious({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchCurious} size={size} {...props} />
}

export function PatchEncouraging({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchEncouraging} size={size} {...props} />
}

export function PatchError({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchError} size={size} {...props} />
}

export function PatchExplanatory({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchExplanatory} size={size} {...props} />
}

export function PatchExploratory({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchExploratory} size={size} {...props} />
}

export function PatchHelpful({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchHelpful} size={size} {...props} />
}

export function PatchHowdy({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchHowdy} size={size} {...props} />
}

export function PatchLaughing({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchLaughing} size={size} {...props} />
}

export function PatchMagic({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchMagic} size={size} {...props} />
}

export function PatchOnFire({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchOnFire} size={size} {...props} />
}

export function PatchSleeping({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchSleeping} size={size} {...props} />
}

export function PatchSporty({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchSporty} size={size} {...props} />
}

export function PatchSuper({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchSuper} size={size} {...props} />
}

export function PatchSurprised({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchSurprised} size={size} {...props} />
}

export function PatchWaving({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchWaving} size={size} {...props} />
}

export function PatchWorried({ size = SIZE, ...props }: PatchProps) {
  return <PatchSvg art={patchWorried} size={size} {...props} />
}
