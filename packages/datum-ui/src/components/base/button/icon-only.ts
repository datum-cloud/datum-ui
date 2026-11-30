import type { VariantProps } from 'class-variance-authority'
import type { buttonVariants } from './button'

type ButtonSize = VariantProps<typeof buttonVariants>['size']

/**
 * Returns the width/padding class that squares off an icon-only button for a
 * given size. Shared by Button and LinkButton to keep their icon-only sizing
 * in sync.
 *
 * Returns '' when the button is not icon-only, or when the size is already
 * self-sizing: 'icon' (square by variant) and 'link' (inline, content-sized —
 * must never be forced to a fixed square).
 */
export function getIconOnlyClass(size: ButtonSize, isIconOnly: boolean): string {
  if (!isIconOnly || size === 'icon' || size === 'link')
    return ''

  switch (size) {
    case 'xs':
      return 'w-7 px-0'
    case 'small':
      return 'w-9 px-0'
    case 'large':
      return 'w-11 px-0'
    default:
      return 'w-9 px-0'
  }
}

/**
 * Returns the padding override for the side(s) of a button that hold an icon.
 *
 * An icon sits much closer to the top and bottom edges than the text padding
 * puts it from the side, so the same padding on both sides leaves it looking
 * pushed inwards. Tightening the icon side brings it closer to evenly inset.
 *
 * Returns '' for sizes with no horizontal padding to tighten ('icon', 'link').
 * Icon-only buttons are handled by getIconOnlyClass instead.
 */
export function getIconSideClass(
  size: ButtonSize,
  sides: { start?: boolean, end?: boolean },
): string {
  if (size === 'icon' || size === 'link')
    return ''

  const [start, end] = (() => {
    switch (size) {
      case 'xs':
        return ['ps-2', 'pe-2']
      case 'small':
        return ['ps-2.5', 'pe-2.5']
      case 'large':
        return ['ps-6', 'pe-6']
      default:
        return ['ps-3', 'pe-3']
    }
  })()

  return [sides.start && start, sides.end && end].filter(Boolean).join(' ')
}
