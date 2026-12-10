import { describe, expect, it } from 'vitest'
import { DURATION, EASE } from '../../../../utils/motion'
import { inlineDetailTransition } from '../components/motion'

describe('inline detail transition', () => {
  it('grows and shrinks over 200ms, ease-out', () => {
    expect(inlineDetailTransition(false)).toEqual({ duration: DURATION.drawerOut, ease: EASE.out })
    expect(DURATION.drawerOut).toBe(0.2)
  })

  it('snaps the height under reduced motion, keeping only a quick fade', () => {
    expect(inlineDetailTransition(true)).toEqual({
      height: { duration: 0 },
      opacity: { duration: DURATION.fast, ease: EASE.out },
    })
  })
})
