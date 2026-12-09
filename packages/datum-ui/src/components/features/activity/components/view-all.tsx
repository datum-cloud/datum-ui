'use client'

import type { MouseEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { createElement } from 'react'
import { cn } from '../../../../utils/cn'
import { Icon } from '../../../icons/icon-wrapper'
import { isSafeHref } from '../utils/href'
import { useActivityStable } from './context'

const LINK
  = 'text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none'

export interface ActivityViewAllProps {
  /** Where the full feed lives. Rendered through Root's `linkComponent` when set. */
  href?: string
  onClick?: (event: MouseEvent<HTMLElement>) => void
  /** Default "View all activity". */
  label?: string
  className?: string
}

/** "View all activity →" under a short feed: a link with `href`, else a button. */
export function ActivityViewAll({ href, onClick, label = 'View all activity', className }: ActivityViewAllProps) {
  const { linkComponent } = useActivityStable()
  const content = (
    <>
      {label}
      <Icon icon={ArrowRight} size={12} aria-hidden />
    </>
  )
  if (href) {
    // Only http(s) or relative hrefs; anything else renders nothing.
    if (!isSafeHref(href))
      return null
    // A host router's Link gets `to` as well as `href`.
    return createElement(
      linkComponent ?? 'a',
      {
        'href': href,
        ...(linkComponent ? { to: href } : {}),
        onClick,
        'data-slot': 'activity-view-all',
        'className': cn(LINK, className),
      },
      content,
    )
  }
  return (
    <button type="button" onClick={onClick} className={cn(LINK, 'cursor-pointer', className)} data-slot="activity-view-all">
      {content}
    </button>
  )
}
