/**
 * The person looking at the feed (`currentUser` on `Activity.Root`). Their
 * own changes read "You" instead of their name; everyone else's are
 * unchanged. The host says who the viewer is; nothing here looks it up.
 */
import type { Activity, ActivityLink } from '../types'
import type { LeadingActor, SummarySegment } from './summary'
import { actorKind } from './actor-kind'
import { actorLabel, actorSecondary, isUserLink, splitLeadingActor, summarySegments } from './summary'

export interface ActivityCurrentUser {
  /** The iam User's name: an activity's `spec.actor.uid`, and a User link's `resource.name`. */
  uid?: string
  /**
   * The username as activities carry it in `spec.actor.name` (usually the
   * verified email). Not a display name: it is compared with the actor's
   * username and email, never with `displayName`.
   */
  username?: string
  /** The verified email. */
  email?: string
}

/** How the viewer is named. */
export const CURRENT_USER_LABELS = {
  /** Opening a sentence or a thread header. */
  subject: 'You',
  /** Anywhere else in a sentence. */
  object: 'you',
  /** After the full name, in a detail. */
  aside: '(you)',
} as const

function fold(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? ''
}

/** One of `values` is the viewer's email or username, ignoring case. Empty values never match. */
function namesCurrentUser(values: readonly (string | undefined)[], currentUser: ActivityCurrentUser): boolean {
  const own = [fold(currentUser.email), fold(currentUser.username)].filter(Boolean)
  return values.some(value => own.includes(fold(value)))
}

/** The activity is the viewer's own: a person (never automation or a service account) with their uid, email or username. */
export function isCurrentUserActor(activity: Pick<Activity, 'spec'>, currentUser: ActivityCurrentUser | undefined): boolean {
  const actor = activity.spec?.actor
  if (!currentUser || !actor || actorKind(activity) !== 'person')
    return false
  return (!!actor.uid && actor.uid === currentUser.uid) || namesCurrentUser([actor.name, actor.email], currentUser)
}

/** The link is a mention of the viewer: an iam User link named by their uid, or marked with their email or username. */
export function isCurrentUserLink(link: ActivityLink, currentUser: ActivityCurrentUser | undefined): boolean {
  if (!currentUser || !isUserLink(link))
    return false
  return (!!link.resource.name && link.resource.name === currentUser.uid) || namesCurrentUser([link.marker], currentUser)
}

/** Verb forms that only follow a third person: "You is", "You was" and "You has" are wrong. */
const THIRD_PERSON_ONLY = new Set(['is', 'was', 'has', 'does', 'isn\'t', 'wasn\'t', 'hasn\'t', 'doesn\'t'])

/**
 * Whether "You" can stand where a name was, given what follows it. Summaries
 * are written by policy templates in the third person, and their words are
 * never rewritten: a name followed by "is" / "was" / "has" / "does", or by a
 * possessive "'s", stays a name.
 */
function youFits(next: SummarySegment | undefined): boolean {
  if (next?.type !== 'text')
    return true
  const after = next.text.replace(/’/g, '\'')
  if (after.startsWith('\''))
    return false
  const word = /^\s*([a-z']+)/i.exec(after)?.[1]?.toLowerCase()
  return !word || !THIRD_PERSON_ONLY.has(word)
}

/**
 * The segments with the viewer's own mentions reading "You" (opening the
 * sentence) or "you" (anywhere else). Only User link spans change, as with
 * display names; each keeps its `marker` and records the name it replaced.
 */
export function currentUserSegments(segments: SummarySegment[], currentUser: ActivityCurrentUser | undefined): SummarySegment[] {
  if (!currentUser)
    return segments
  return segments.map((segment, index) => {
    if (segment.type !== 'link' || !isCurrentUserLink(segment.link, currentUser) || !youFits(segments[index + 1]))
      return segment
    return {
      ...segment,
      text: index === 0 ? CURRENT_USER_LABELS.subject : CURRENT_USER_LABELS.object,
      substituted: true,
      replaced: segment.text,
    }
  })
}

/** A summary that opens with the viewer's name as plain text (no User link) can open with "You". */
export function opensWithCurrentUser(
  activity: Pick<Activity, 'spec'>,
  lead: LeadingActor,
  currentUser: ActivityCurrentUser | undefined,
): boolean {
  return !lead.linked && isCurrentUserActor(activity, currentUser) && youFits(lead.rest[0])
}

/** Who the plain text is for: the viewer (for "You") and Root's `showSystemDetails`. */
export interface SummaryPlainTextOptions {
  currentUser?: ActivityCurrentUser
  systemDetails?: boolean
}

/**
 * The summary as a row shows it, as plain text: for accessible names,
 * titles and tooltips. A sentence that opens with its actor opens with the
 * actor's label instead ("You", "Datum" for automation unless
 * `systemDetails`, or the display name), so a controller's internal name never
 * reaches hover or spoken text that the row itself hides. Without a viewer the
 * viewer's own changes keep their name.
 */
export function summaryPlainText(activity: Pick<Activity, 'spec'>, { currentUser, systemDetails = false }: SummaryPlainTextOptions = {}): string {
  const segments = currentUserSegments(summarySegments(activity), currentUser)
  const lead = splitLeadingActor(activity, segments, { systemDetails })
  if (!lead)
    return segments.map(s => s.text).join('')
  const name = opensWithCurrentUser(activity, lead, currentUser) ? CURRENT_USER_LABELS.subject : lead.name
  return name + lead.rest.map(s => s.text).join('')
}

/** Who an actor is, for hover text: "Alice Nguyen · alice@example.com". */
export function actorIdentity(activity: Pick<Activity, 'spec'>): string {
  const label = actorLabel(activity)
  const secondary = actorSecondary(activity)
  return secondary ? `${label} · ${secondary}` : label
}

/** Who a "You" mention stands for, for hover text: the name it replaced and the verified email. */
export function mentionIdentity(segment: { replaced?: string, marker: string }): string | undefined {
  if (segment.replaced === undefined)
    return undefined
  return segment.replaced === segment.marker ? segment.marker : `${segment.replaced} · ${segment.marker}`
}
