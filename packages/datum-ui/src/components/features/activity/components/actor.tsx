'use client'

import type { LucideIcon } from 'lucide-react'
import type { Activity } from '../types'
import type { ActorKind } from '../utils/actor-kind'
import { Bot, KeyRound, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Avatar, AvatarFallback, AvatarImage } from '../../../base/avatar'
import { Tooltip } from '../../../base/tooltip'
import { Icon } from '../../../icons/icon-wrapper'
import { actorKind, STAFF_DISCLOSURE } from '../utils/actor-kind'
import { isAvatarBroken, markAvatarBroken } from '../utils/avatar'
import { actorInitials, actorLabel, actorSecondary } from '../utils/summary'

/** One glyph per non-person actor, all from the same set, same size and tone. */
const KIND_ICON: Record<Exclude<ActorKind, 'person'>, LucideIcon> = {
  staff: ShieldCheck,
  serviceaccount: KeyRound,
  system: Bot,
}

const SIZE = {
  /** Compact rails and one-liners: 16px avatar, 14px glyph. */
  sm: { box: 'size-4', text: 'text-[8px]', icon: 14 },
  /** Rows and the detail: 20px avatar, 16px glyph. */
  md: { box: 'size-5', text: 'text-[9px]', icon: 16 },
} as const

export interface ActivityActorProps {
  activity: Activity
  /** `md` (20px) for rows, `sm` (16px) for compact rails and one-liners. Default `md`. */
  size?: 'sm' | 'md'
  /** Show the display name beside the mark. Default false. */
  showName?: boolean
  /** Name and email (or the staff disclosure) on hover. Off when an enclosing element has a tooltip. Default true. */
  tooltip?: boolean
  className?: string
}

/**
 * The actor's mark, optionally with the name. People get their avatar
 * (initials while it loads, or if it fails). Everyone else gets one quiet
 * glyph on no background: a shield for Datum staff (always "Datum Support",
 * with the staff-access disclosure in the tooltip and for screen readers), a
 * key for service accounts, a bot for automation. Failed image URLs are
 * remembered for the session so other rows don't retry them.
 */
export function ActivityActor({ activity, size = 'md', showName = false, tooltip = true, className }: ActivityActorProps) {
  const label = actorLabel(activity)
  const kind = actorKind(activity)
  const secondary = actorSecondary(activity)
  const url = (kind === 'person' && activity.spec?.actor?.avatarUrl?.trim()) || undefined
  // Keyed by URL, so a row whose actor changes gets a fresh attempt.
  const [failedUrl, setFailedUrl] = useState<string>()
  const showImage = !!url && failedUrl !== url && !isAvatarBroken(url)
  const dims = SIZE[size]

  const mark = kind === 'person'
    ? (
        <Avatar aria-hidden data-slot="activity-actor-mark" data-kind={kind} className={cn('shrink-0 select-none', dims.box)}>
          {showImage && (
            <AvatarImage
              src={url}
              alt=""
              referrerPolicy="no-referrer"
              className="animate-in fade-in-0 object-cover duration-150 ease-out"
              onLoadingStatusChange={(status) => {
                if (status === 'error') {
                  markAvatarBroken(url)
                  setFailedUrl(url)
                }
              }}
            />
          )}
          <AvatarFallback className={cn('bg-foreground/10 text-foreground font-medium uppercase', dims.text)}>
            {actorInitials(label)}
          </AvatarFallback>
        </Avatar>
      )
    : (
        <span
          aria-hidden
          data-slot="activity-actor-mark"
          data-kind={kind}
          className={cn('text-muted-foreground flex shrink-0 items-center justify-center', dims.box)}
        >
          <Icon icon={KIND_ICON[kind]} size={dims.icon} />
        </span>
      )

  const content = (
    <span
      className={cn('inline-flex min-w-0 shrink-0 items-center gap-2', tooltip && 'pointer-events-auto relative', className)}
      data-slot="activity-actor"
    >
      {mark}
      {/* Staff access is disclosed to everyone, not only on hover. */}
      {kind === 'staff' && <span className="sr-only">Staff access. </span>}
      {showName && <span className="truncate">{label}</span>}
    </span>
  )

  if (!tooltip)
    return content

  const message = kind === 'staff'
    ? (
        <span className="flex max-w-64 flex-col gap-1">
          <span className="font-medium">
            {label}
            {' · Staff access'}
          </span>
          <span>{STAFF_DISCLOSURE}</span>
        </span>
      )
    : secondary ? `${label} · ${secondary}` : label

  return (
    <Tooltip message={message} side="top">
      {content}
    </Tooltip>
  )
}
