'use client'

import { motion } from 'motion/react'
import { useLoaderAnimates } from '../../../patch/loader-hooks'

const SWEEP_SECONDS = 1.8

// Transparent at the tile edges, a soft foreground highlight in the middle. The
// tile is 200% wide and the sweep moves one tile (200%), so the loop is
// seamless. Base tokens are used because the `--color-*` theme aliases may not
// be emitted in a consumer's build.
const HIGHLIGHT_BACKGROUND = 'linear-gradient(100deg, transparent 35%, var(--foreground) 50%, transparent 65%)'

/**
 * Muted label with a highlight sweeping across it.
 *
 * Fail-safe by structure: the label is always plain, visible muted text and is
 * the only thing assistive tech reads. The sweep is an aria-hidden duplicate
 * laid exactly over it that carries only the moving highlight (gradient clipped
 * to text, transparent fill). If the gradient or `background-clip` fails, only
 * the overlay disappears and the label stays. Before hydration and under
 * reduced motion there is no overlay.
 */
export function ShimmerText({ children }: { children: string }) {
  const animates = useLoaderAnimates()

  return (
    <span className="relative inline-block whitespace-nowrap">
      <span className="text-muted-foreground">{children}</span>
      {animates && (
        <motion.span
          aria-hidden="true"
          data-slot="tool-label-shimmer"
          className="pointer-events-none absolute inset-0 bg-clip-text whitespace-nowrap"
          style={{
            WebkitTextFillColor: 'transparent',
            backgroundImage: HIGHLIGHT_BACKGROUND,
            backgroundSize: '200% 100%',
          }}
          initial={{ backgroundPosition: '100% 0' }}
          animate={{ backgroundPosition: '-100% 0' }}
          transition={{ duration: SWEEP_SECONDS, ease: 'linear', repeat: Infinity }}
        >
          {children}
        </motion.span>
      )}
    </span>
  )
}
