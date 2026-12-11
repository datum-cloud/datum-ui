'use client'

import type { MouseEvent, ReactNode } from 'react'
import type { Activity, ResourceRef } from '../types'
import type { ActivityResolvedLink } from './types'
import { createElement } from 'react'
import { cn } from '../../../../utils/cn'
import { DateTime } from '../../date-time'
import { useActivityClock } from '../hooks/use-activity-clock'
import { clockTime, compactTime } from '../utils/compact-time'
import { actorIdentity, CURRENT_USER_LABELS, currentUserSegments, mentionIdentity, opensWithCurrentUser } from '../utils/current-user'
import { isSafeHref } from '../utils/href'
import { resourceTitle } from '../utils/meta'
import { actorSecondary, capitalizeSentence, splitLeadingActor, summarySegments } from '../utils/summary'
import { useActivityStable } from './context'

/** Names (who, what) carry the sentence; everything else is quiet. */
const NAME = 'text-foreground font-medium'
const QUIET = 'text-muted-foreground'

const LINK_CLASS
  = 'text-foreground pointer-events-auto relative rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none'

/** Links inside a clickable row must not also open the row. */
function stop(event: MouseEvent) {
  event.stopPropagation()
}

/**
 * Renders a resolved link: an anchor (through Root's `linkComponent` when
 * set), or a button for `{ onClick }`. An unsafe href (`javascript:`,
 * `data:`, any scheme but http/https) renders as plain text.
 */
export function ActivityAnchor({
  link,
  className,
  title,
  children,
}: {
  link: ActivityResolvedLink
  className?: string
  title?: string
  children: ReactNode
}) {
  const { linkComponent } = useActivityStable()
  if (!('href' in link)) {
    return (
      <button
        type="button"
        title={title}
        className={cn(LINK_CLASS, 'cursor-pointer text-left', className)}
        onClick={(event) => {
          stop(event)
          link.onClick(event)
        }}
      >
        {children}
      </button>
    )
  }
  if (!isSafeHref(link.href))
    return <span className={cn(NAME, className)} title={title}>{children}</span>
  // A host router's Link gets `to` as well as `href`.
  return createElement(
    linkComponent ?? 'a',
    {
      href: link.href,
      ...(linkComponent ? { to: link.href } : {}),
      target: link.target,
      rel: link.rel,
      title,
      className: cn(LINK_CLASS, className),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        stop(event)
        link.onClick?.(event)
      },
    },
    children,
  )
}

/** A resource as "Kind name", linked when `resolveLink` knows where it lives. */
export function ActivityResourceName({
  resource,
  activity,
  className,
}: {
  resource: ResourceRef
  activity: Activity
  className?: string
}) {
  const { resolveLink } = useActivityStable()
  const text = resourceTitle(resource)
  const link = resolveLink?.({ resource, activity })
  return link
    ? <ActivityAnchor link={link} className={className}>{text}</ActivityAnchor>
    : <span className={cn(NAME, className)}>{text}</span>
}

/**
 * The summary as a sentence: who and what in medium weight, the verb and
 * connecting words quiet. A mention's kind ("HTTPProxy" in "HTTPProxy
 * api-gateway") is a quiet word too; only the name is emphasised. Mentions
 * become links through `resolveLink`. People are shown by display name
 * (self-asserted, so always plain text). The activity's own resource is a
 * mention too, whether or not the server sent a link for it.
 *
 * The viewer's own mentions (Root's `currentUser`) read "You" / "you", with
 * who that is as the hover text.
 *
 * `omitActor` is for a row under a header that already names the actor: a
 * sentence that opens with the actor loses the name and is capitalised
 * ("Deleted Secret tls-cert"); the name stays for screen readers. A sentence
 * that opens with anything else is shown whole.
 */
export function ActivitySummaryText({
  activity,
  links = true,
  omitActor = false,
}: {
  activity: Activity
  links?: boolean
  omitActor?: boolean
}) {
  const { resolveLink, currentUser, showSystemDetails } = useActivityStable()
  const segments = currentUserSegments(summarySegments(activity), currentUser)
  const display = { systemDetails: showSystemDetails }
  if (segments.length === 0)
    return <span className={QUIET}>No summary</span>

  // Automation and service accounts have no User link: when the sentence
  // opens with the raw actor name, show the actor's label there instead.
  const lead = splitLeadingActor(activity, segments, display)
  const you = !!lead && opensWithCurrentUser(activity, lead, currentUser)
  const leadName = you ? CURRENT_USER_LABELS.subject : lead?.name
  let shown = segments
  let prefix: ReactNode = null
  if (lead && omitActor) {
    const [next, ...others] = lead.rest
    shown = next?.type === 'text' ? [{ type: 'text', text: capitalizeSentence(next.text) }, ...others] : lead.rest
    prefix = <span className="sr-only">{`${leadName} `}</span>
  }
  else if (lead && !lead.linked) {
    shown = lead.rest
    prefix = <span className={NAME} title={you ? actorIdentity(activity) : actorSecondary(activity, display)}>{leadName}</span>
  }

  return (
    <>
      {prefix}
      {shown.map((segment, index) => {
        const key = `${index}-${segment.text}`
        if (segment.type === 'text')
          return <span key={key} className={QUIET}>{segment.text}</span>
        // "HTTPProxy api-gateway": the kind is a plain word, the name stands out.
        const kind = segment.link.resource.kind
        const kindPrefix = !segment.substituted && kind && segment.text.startsWith(`${kind} `) ? `${kind} ` : ''
        const name = segment.text.slice(kindPrefix.length)
        const resolved = links ? resolveLink?.({ resource: segment.link.resource, link: segment.link, activity }) : undefined
        // A display name stands in for the verified email, which stays on hover.
        const title = mentionIdentity(segment) ?? (segment.substituted ? segment.marker : undefined)
        return (
          <span key={key} data-marker={segment.substituted ? segment.marker : undefined}>
            {kindPrefix && <span className={QUIET}>{kindPrefix}</span>}
            {resolved
              ? <ActivityAnchor link={resolved} title={title}>{name}</ActivityAnchor>
              : <span className={NAME} title={title}>{name}</span>}
          </span>
        )
      })}
    </>
  )
}

/**
 * The row's time. `relative` is compact: "3m", "2h", "6d", then a short date
 * ("12 Nov") after a week. `clock` is the time of day ("14:32"), for rows
 * under a day header that already gives the date. `absolute` is both
 * ("9 Dec, 14:32"). The exact local time and UTC are in the tooltip.
 */
export function ActivityTime({
  activity,
  mode = 'relative',
  tooltip = true,
  prefix,
  className,
}: {
  activity: Activity
  mode?: 'relative' | 'absolute' | 'clock'
  tooltip?: boolean
  /** Text before the time, e.g. "· " for the inline form. */
  prefix?: string
  className?: string
}) {
  // Re-render on the shared 30s clock so relative times stay fresh.
  const now = useActivityClock()
  const ts = activity.metadata?.creationTimestamp
  if (!ts)
    return null
  const classes = cn('text-muted-foreground shrink-0 text-xs whitespace-nowrap tabular-nums', className)
  if (mode === 'absolute') {
    return <DateTime date={ts} variant="absolute" format="d MMM, HH:mm" tooltip={tooltip ? 'detailed' : false} className={classes} />
  }
  const text = mode === 'clock' ? clockTime(ts) : compactTime(ts, now)?.text
  if (!text)
    return null
  const time = (
    <time dateTime={ts} className={cn(classes, tooltip && 'pointer-events-auto relative cursor-default')} data-slot="activity-time">
      {prefix}
      {text}
    </time>
  )
  return tooltip ? <DateTime date={ts} tooltip="detailed">{time}</DateTime> : time
}
