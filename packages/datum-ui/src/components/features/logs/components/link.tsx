'use client'

import type { MouseEvent, ReactNode } from 'react'
import { createElement } from 'react'
import { cn } from '../../../../utils/cn'
import { isSafeHref } from '../../activity/utils/href'
import { useLogs } from '../hooks/use-logs'

export interface LogsLinkProps {
  href: string
  /** Called on click as well as following the link (e.g. to route client-side). */
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  title?: string
  className?: string
  children: ReactNode
}

/**
 * A link inside a table cell or a detail section. It renders through Root's
 * `linkComponent` (React Router's `Link`, Next's `Link`; it gets `href` and
 * `to`), and a click on it doesn't also select the row. Only `http:`,
 * `https:`, protocol-relative, root-relative and relative hrefs become links;
 * anything else (`javascript:`, `data:`) renders as plain text.
 */
export function LogsLink({ href, onClick, title, className, children }: LogsLinkProps) {
  const { linkComponent } = useLogs()
  if (!isSafeHref(href))
    return <span className={className} title={title}>{children}</span>
  return createElement(
    linkComponent ?? 'a',
    {
      'href': href,
      ...(linkComponent ? { to: href } : {}),
      title,
      'data-slot': 'logs-link',
      'className': cn(
        'text-foreground rounded-sm underline-offset-4 hover:underline focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        className,
      ),
      'onClick': (event: MouseEvent<HTMLAnchorElement>) => {
        event.stopPropagation()
        onClick?.(event)
      },
    },
    children,
  )
}
