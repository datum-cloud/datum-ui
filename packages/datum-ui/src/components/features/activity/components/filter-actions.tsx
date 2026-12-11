'use client'

import type { Activity, ActivityFacetField } from '../types'
import { Ellipsis, EllipsisVertical } from 'lucide-react'
import { Fragment } from 'react'
import { cn } from '../../../../utils/cn'
import { Icon } from '../../../icons/icon-wrapper'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../dropdown'
import { actorKind } from '../utils/actor-kind'
import { actorLabel } from '../utils/summary'
import { useActivityStable } from './context'

interface Target {
  field: ActivityFacetField
  label: string
  value: string
  display: string
}

function targets(activity: Activity, systemDetails: boolean): Target[] {
  const out: Target[] = []
  const actor = activity.spec?.actor?.name
  // Automation is one "Datum" unless staff asked for detail; filtering by one
  // controller's name would contradict that (the "Show system activity"
  // switch, `changeSource`, covers it).
  if (actor && (systemDetails || actorKind(activity) !== 'system'))
    out.push({ field: 'actors', label: 'Actor', value: actor, display: actorLabel(activity, { systemDetails }) })
  const kind = activity.spec?.resource?.kind
  if (kind)
    out.push({ field: 'kinds', label: 'Resource type', value: kind, display: kind })
  const name = activity.spec?.resource?.name
  if (name)
    out.push({ field: 'names', label: 'Resource', value: name, display: name })
  return out
}

/**
 * "Only this" / "Exclude" for the row's actor, resource type and name.
 * Revealed on row hover or keyboard focus; always visible on touch screens.
 */
export function ActivityRowActions({ activity }: { activity: Activity }) {
  const { applyFilterAction, showSystemDetails } = useActivityStable()
  const items = targets(activity, showSystemDetails)
  if (items.length === 0)
    return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Filter by this activity"
          data-slot="activity-row-actions"
          className={cn(
            'text-muted-foreground hover:text-foreground hover:bg-muted relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md',
            'transition-[opacity,background-color,color] duration-150 ease-out focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
            'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
          )}
        >
          <Icon icon={EllipsisVertical} size={14} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        {items.map((target, index) => (
          <Fragment key={target.field}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-muted-foreground truncate text-xs font-normal">
              {target.label}
              {': '}
              {target.display}
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => applyFilterAction('only', target.field, target.value)}>
              Only this
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => applyFilterAction('exclude', target.field, target.value)}>
              Exclude
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface ActivityFilterTarget {
  field: ActivityFacetField
  value: string
  /** What the value is, e.g. "actor", "resource type". */
  noun: string
}

/**
 * One quiet ⋯ menu beside a value in the detail, with "Show only" and
 * "Exclude" for each thing the value can filter by.
 */
export function ActivityValueMenu({ label, targets: items }: { label: string, targets: ActivityFilterTarget[] }) {
  const { applyFilterAction } = useActivityStable()
  if (items.length === 0)
    return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-slot="activity-value-menu"
          className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-[background-color,color] duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon icon={Ellipsis} size={14} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((target, index) => (
          <Fragment key={target.field}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => applyFilterAction('only', target.field, target.value)}>
              Show only this
              {' '}
              {target.noun}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => applyFilterAction('exclude', target.field, target.value)}>
              Exclude this
              {' '}
              {target.noun}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
