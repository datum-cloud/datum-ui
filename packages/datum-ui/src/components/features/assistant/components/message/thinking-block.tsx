/*
 * Intentional pattern: `startedAt` and `duration` refs measure render-to-render
 * elapsed time for the thinking indicator. Reading/writing refs during render
 * is required to derive the display label without an extra re-render cycle.
 * Date.now() during render is acceptable here because the component re-renders
 * driven by the parent's `isStreaming` prop, not by Date itself.
 */
import type { CSSProperties } from 'react'
import { patchCurious, thinkingLabel } from '@datum-cloud/datum-ui-assistant-core'
import { ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { cn } from '../../../../../utils/cn'
import { Icon } from '../../../../icons/icon-wrapper'
import { PatchSvg } from '../../../patch/patch-svg'

/** Height of Patch's mark in the row, matching the 14px chevron. */
const MARK_PX = 14

/** Cropped to the figure, so the mark's width follows the art's aspect ratio. */
const MARK_STYLE: CSSProperties = {
  height: MARK_PX,
  width: (MARK_PX * patchCurious.bounds.width) / patchCurious.bounds.height,
}

export function ThinkingBlock({
  text,
  isStreaming = false,
}: {
  text: string
  isStreaming?: boolean
}) {
  const [open, setOpen] = useState(false)
  const startedAt = useRef<number | null>(null)
  const duration = useRef<number | null>(null)

  if (isStreaming && startedAt.current === null) {
    startedAt.current = Date.now()
  }
  if (!isStreaming && startedAt.current !== null && duration.current === null) {
    duration.current = Math.round((Date.now() - startedAt.current) / 1000)
  }

  const label = thinkingLabel(isStreaming, duration.current)

  return (
    <div className="mb-3">
      <button
        onClick={() => !isStreaming && setOpen(o => !o)}
        disabled={isStreaming}
        className={cn(
          'text-muted-foreground flex items-center gap-1.5 text-xs transition-colors',
          !isStreaming && 'hover:text-foreground cursor-pointer',
          isStreaming && 'cursor-default',
        )}
      >
        <PatchSvg
          art={patchCurious}
          cropToBounds
          className={cn('shrink-0', isStreaming && 'animate-pulse')}
          style={MARK_STYLE}
        />
        <span>{label}</span>
        {!isStreaming && (
          <Icon
            icon={ChevronDown}
            className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-180')}
          />
        )}
      </button>

      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200',
          open && !isStreaming ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="text-muted-foreground/75 border-muted-foreground/20 mt-2 border-l-2 pl-3 text-xs leading-relaxed whitespace-pre-wrap">
            {text}
          </div>
        </div>
      </div>
    </div>
  )
}
