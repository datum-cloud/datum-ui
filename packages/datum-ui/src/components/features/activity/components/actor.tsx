'use client'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Activity } from '../types'
import type { ActorKind } from '../utils/actor-kind'
import { Bot, Boxes, Braces, KeyRound, Plug, Terminal } from 'lucide-react'
import { use, useState } from 'react'
import { cn } from '../../../../utils/cn'
import { Avatar, AvatarFallback, AvatarImage } from '../../../base/avatar'
import { Tooltip } from '../../../base/tooltip'
import { Icon } from '../../../icons/icon-wrapper'
import { LogoIcon } from '../../logo'
import { actorKind, SYSTEM_ACTOR_DESCRIPTION } from '../utils/actor-kind'
import { isAvatarBroken, markAvatarBroken } from '../utils/avatar'
import { isHttpsUrl } from '../utils/href'
import { INTERFACE_DISCLAIMER, interfaceLabel, interfaceName } from '../utils/interface'
import { ownValue } from '../utils/own'
import { actorInitials, actorLabel, actorSecondary } from '../utils/summary'
import { ActivityStableContext } from './context'

/** One glyph per non-person actor, all from the same set, same size and tone. */
const KIND_ICON: Record<Exclude<ActorKind, 'person'>, LucideIcon> = {
  serviceaccount: KeyRound,
  system: Bot,
}

const SIZE = {
  /** Compact rails and one-liners: 16px avatar, 14px glyph. */
  sm: { box: 'size-4', text: 'text-[8px]', icon: 14, filled: false },
  /** The detail: 20px avatar, 16px glyph. */
  md: { box: 'size-5', text: 'text-[9px]', icon: 16, filled: false },
  /** Feed rows: a 28px column where every mark is a circle, so the left edge lines up. */
  lg: { box: 'size-7', text: 'text-[11px]', icon: 14, filled: true },
} as const

/** A glyph per interface worth a badge. The console is the default and a controller is the actor itself: neither gets one. */
const INTERFACE_ICON: Partial<Record<string, LucideIcon>> = {
  cli: Terminal,
  api: Braces,
  terraform: Boxes,
  mcp: Plug,
}

/**
 * How the change was made, as a small badge for an avatar's corner: CLI,
 * API, Terraform or MCP. Nothing for the console, a controller or an
 * unknown interface. The interface is client-reported, and the tooltip says
 * so.
 */
export function ActivityInterfaceBadge({ activity, className }: { activity: Activity, className?: string }) {
  const iface = activity.spec?.interface
  // Own keys only: the type is whatever the client reported ("toString", say).
  const glyph = iface?.type ? ownValue(INTERFACE_ICON, iface.type) : undefined
  const label = interfaceLabel({ type: iface?.type ?? 'unknown' })
  if (!glyph || !label)
    return null
  const detail = interfaceLabel(iface)
  return (
    <Tooltip
      side="top"
      message={(
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{detail}</span>
          <span>{INTERFACE_DISCLAIMER}</span>
        </span>
      )}
    >
      <span
        role="img"
        aria-label={label}
        data-slot="activity-interface-badge"
        data-interface={iface?.type}
        className={cn(
          'bg-background text-foreground ring-border pointer-events-auto relative flex size-4 items-center justify-center rounded-full ring-1',
          className,
        )}
      >
        <Icon icon={glyph} size={10} aria-hidden />
      </span>
    </Tooltip>
  )
}

export interface ActivityActorProps {
  activity: Activity
  /** `lg` (28px, every mark a circle) for feed rows, `md` (20px) for the detail, `sm` (16px) for compact rails and one-liners. Default `md`. */
  size?: 'sm' | 'md' | 'lg'
  /** Overlay the interface (CLI, API, Terraform, MCP) on the mark's corner. Default false. */
  interfaceBadge?: boolean
  /** Show the display name beside the mark. Default false. */
  showName?: boolean
  /** Name and email (or the full name behind a short one) on hover. Off when an enclosing element has a tooltip. Default true. */
  tooltip?: boolean
  className?: string
}

/**
 * The actor's mark, optionally with the name. People get their avatar
 * (initials while it loads, or if it fails). Everyone else gets one glyph: a
 * key for service accounts, a bot for automation. At `lg` the glyph sits in a
 * filled circle the size of an avatar, and automation shows the Datum mark,
 * since it is the platform acting. Failed image URLs are remembered for the session so other
 * rows don't retry them.
 */
export function ActivityActor({
  activity,
  size = 'md',
  interfaceBadge = false,
  showName = false,
  tooltip = true,
  className,
}: ActivityActorProps) {
  // Optional, so the mark also works outside Root.
  const showSystemDetails = use(ActivityStableContext)?.showSystemDetails ?? false
  const display = { systemDetails: showSystemDetails }
  const label = actorLabel(activity, display)
  const kind = actorKind(activity)
  // Automation says what it was, not which controller, unless staff asked.
  const secondary = kind === 'system' && !showSystemDetails ? SYSTEM_ACTOR_DESCRIPTION : actorSecondary(activity, display)
  // Only an absolute https: URL is loaded; anything else shows initials.
  const avatarUrl = kind === 'person' ? activity.spec?.actor?.avatarUrl?.trim() : undefined
  const url = isHttpsUrl(avatarUrl) ? avatarUrl : undefined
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
          className={cn(
            'flex shrink-0 items-center justify-center',
            dims.box,
            !dims.filled && 'text-muted-foreground',
            dims.filled && 'rounded-full',
            dims.filled && (kind === 'system' ? 'bg-foreground text-background' : 'bg-foreground/10 text-foreground'),
          )}
        >
          {dims.filled && kind === 'system'
            ? <LogoIcon decorative className="size-3.5 [&_path]:fill-current" />
            : <Icon icon={KIND_ICON[kind]} size={dims.icon} />}
        </span>
      )

  const named = (
    <span
      className={cn('inline-flex min-w-0 shrink-0 items-center gap-2', tooltip && 'pointer-events-auto relative', !interfaceBadge && className)}
      data-slot="activity-actor"
    >
      {mark}
      {showName && <span className="truncate">{label}</span>}
    </span>
  )
  // The badge is a sibling of the mark, not inside it, so each has its own tooltip.
  const wrap = (node: ReactNode) => interfaceBadge
    ? (
        <span className={cn('relative inline-flex shrink-0', className)}>
          {node}
          <ActivityInterfaceBadge activity={activity} className="absolute -bottom-1 -left-1.5" />
        </span>
      )
    : node

  if (!tooltip)
    return wrap(named)

  const message = secondary ? `${label} · ${secondary}` : label

  return wrap(
    <Tooltip message={message} side="top">
      {named}
    </Tooltip>,
  )
}

/**
 * How the change was made, as a quiet tag beside a row's time: the interface's
 * glyph and short name ("CLI", "API", "MCP", "Terraform"), with the client and
 * the "not verified" note on hover. Nothing for the console (the default), a
 * controller or an unknown interface.
 */
export function ActivityInterfaceTag({ activity, className }: { activity: Activity, className?: string }) {
  const iface = activity.spec?.interface
  const glyph = iface?.type ? ownValue(INTERFACE_ICON, iface.type) : undefined
  const name = iface?.type ? interfaceName(iface.type) : undefined
  if (!glyph || !name)
    return null
  return (
    <Tooltip
      side="top"
      message={(
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{interfaceLabel(iface)}</span>
          <span>{INTERFACE_DISCLAIMER}</span>
        </span>
      )}
    >
      <span
        data-slot="activity-interface-tag"
        data-interface={iface?.type}
        className={cn('text-muted-foreground pointer-events-auto relative inline-flex shrink-0 cursor-default items-center gap-1 text-xs whitespace-nowrap', className)}
      >
        <Icon icon={glyph} size={12} aria-hidden />
        <span>
          <span className="sr-only">via </span>
          {name}
        </span>
      </span>
    </Tooltip>
  )
}
