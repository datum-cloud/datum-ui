/**
 * Splits an activity summary into plain text and link segments using the
 * activity's `links` (each link names a `marker` substring of the summary).
 *
 * Display names are structured data, never baked into the summary: the
 * server keeps the verified email in `spec.summary`, and the actor's mention
 * is a `spec.links` entry pointing at an iam User. A display name is
 * substituted ONLY on those exact link spans (never by free-text replacement),
 * and the original marker (the verified email) is kept for a tooltip. Display
 * names are self-asserted: render them as plain text. They are capped here.
 */
import type { Activity, ActivityLink } from '../types'
import { actorKind, serviceAccountName, STAFF_DISPLAY_NAME, staffIdentities } from './actor-kind'

export type SummarySegment
  = | { type: 'text', text: string }
    | {
      type: 'link'
      /** What to show: a display name for User links when known, else the marker. */
      text: string
      /**
       * The exact summary text the link covers (for a User, the verified
       * email). For a Datum staff actor it's withheld and equals `text`.
       */
      marker: string
      /** `text` is a display name substituted for `marker`. */
      substituted: boolean
      /** The span is a Datum staff actor, shown as "Datum Support": render as plain text, never link it. */
      staff?: boolean
      link: ActivityLink
    }

/**
 * Control (Cc) and format (Cf) characters: zero-width spaces and joiners,
 * bidi overrides and isolates, soft hyphens, BOMs.
 */
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu

/** Max visible length of a self-asserted display name. */
export const DISPLAY_NAME_MAX = 64

/**
 * Plain, bounded display text: control and bidi characters removed,
 * whitespace collapsed, capped at DISPLAY_NAME_MAX with an ellipsis.
 * Empty → undefined.
 */
export function cleanDisplayName(value: string | undefined): string | undefined {
  if (!value)
    return undefined
  const text = value
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text)
    return undefined
  return text.length > DISPLAY_NAME_MAX
    ? `${text.slice(0, DISPLAY_NAME_MAX - 1).trimEnd()}…`
    : text
}

/** The link points at an iam User (an actor / person mention). */
export function isUserLink(link: ActivityLink): boolean {
  return link.resource?.apiGroup === 'iam.miloapis.com' && link.resource?.kind === 'User'
}

/**
 * Text for one link span: a User link's own display name; else, when the
 * span is exactly the actor's name, the actor's display name; else the marker.
 */
export function linkDisplayText(
  link: ActivityLink,
  marker: string,
  actor: { name?: string, displayName?: string } | undefined,
): { text: string, substituted: boolean } {
  if (isUserLink(link)) {
    const own = cleanDisplayName(link.displayName)
    if (own)
      return { text: own, substituted: true }
  }
  if (actor?.name && marker === actor.name && (actor as { type?: string }).type !== 'staff') {
    const name = cleanDisplayName(actor.displayName)
    if (name)
      return { text: name, substituted: true }
  }
  return { text: marker, substituted: false }
}

/**
 * In a staff activity, whether a User link is the staff actor: its marker or
 * resource is one of the actor's identities, or it opens the summary (where
 * policy templates put the actor).
 */
function isStaffActorLink(link: ActivityLink, marker: string, start: number, identities: Set<string>): boolean {
  return identities.has(marker)
    || identities.has(link.resource?.name ?? '')
    || identities.has(link.resource?.uid ?? '')
    || (start === 0 && isUserLink(link))
    || marker === STAFF_DISPLAY_NAME
}

/** Replace a staff actor's identities in plain text with "Datum Support". */
function redactStaff(text: string, identities: Set<string>): string {
  let out = text
  // Longest first, so an email is replaced before a shorter name inside it.
  for (const value of [...identities].sort((a, b) => b.length - a.length)) {
    if (value.length >= 3)
      out = out.split(value).join(STAFF_DISPLAY_NAME)
  }
  return out
}

export function summarySegments(activity: Pick<Activity, 'spec'>): SummarySegment[] {
  const summary = activity.spec?.summary ?? ''
  const links = activity.spec?.links ?? []
  if (!summary)
    return []
  const staff = actorKind(activity) === 'staff'
  const identities = staffIdentities(activity)

  // Place each marker at its first occurrence after any earlier match, longest
  // first so "HTTPProxy api-gateway" wins over a nested "api-gateway".
  const placed: { start: number, end: number, link: ActivityLink }[] = []
  const sorted = links
    .filter(l => l.marker)
    .sort((a, b) => b.marker.length - a.marker.length)
  for (const link of sorted) {
    let from = 0
    while (from <= summary.length) {
      const start = summary.indexOf(link.marker, from)
      if (start < 0)
        break
      const end = start + link.marker.length
      if (!placed.some(p => start < p.end && end > p.start)) {
        placed.push({ start, end, link })
        break
      }
      from = start + 1
    }
  }
  placed.sort((a, b) => a.start - b.start)

  // Datum staff stay anonymous on screen even if a record leaks who they are
  // (defence in depth; the server already withholds it).
  const plain = (text: string) => (staff ? redactStaff(text, identities) : text)
  const out: SummarySegment[] = []
  let cursor = 0
  for (const p of placed) {
    if (p.start > cursor)
      out.push({ type: 'text', text: plain(summary.slice(cursor, p.start)) })
    const marker = summary.slice(p.start, p.end)
    if (staff && isStaffActorLink(p.link, marker, p.start, identities)) {
      out.push({ type: 'link', text: STAFF_DISPLAY_NAME, marker: STAFF_DISPLAY_NAME, substituted: false, staff: true, link: p.link })
    }
    else {
      const { text, substituted } = linkDisplayText(p.link, marker, activity.spec?.actor)
      out.push({ type: 'link', text, marker, substituted, link: p.link })
    }
    cursor = p.end
  }
  if (cursor < summary.length)
    out.push({ type: 'text', text: plain(summary.slice(cursor)) })
  return out
}

/** The summary as displayed (with display-name substitutions), as plain text. */
export function summaryDisplayText(activity: Pick<Activity, 'spec'>): string {
  return summarySegments(activity).map(s => s.text).join('')
}

/** "system:serviceaccount:ns:name" → "name"; other names unchanged. */
export function shortActorName(name: string | undefined): string {
  if (!name)
    return 'Unknown'
  if (name.startsWith('system:serviceaccount:'))
    return name.split(':').pop() || name
  return name
}

/**
 * Visible name for an actor: the server-populated display name, else the
 * (shortened) actor name, usually the email for people.
 */
export function actorLabel(activity: Pick<Activity, 'spec'>): string {
  const actor = activity.spec?.actor
  if (!actor)
    return 'Unknown'
  const kind = actorKind(activity)
  // Always the role, never a person, whatever `actor.name` says.
  if (kind === 'staff')
    return STAFF_DISPLAY_NAME
  if (kind === 'serviceaccount')
    return serviceAccountName(actor.name)
  return cleanDisplayName(actor.displayName) || shortActorName(actor.name)
}

/**
 * Secondary identity for tooltips / muted text: the email (or raw name) when
 * it isn't already the visible label. Undefined when there's nothing to add.
 */
export function actorSecondary(activity: Pick<Activity, 'spec'>): string | undefined {
  const actor = activity.spec?.actor
  if (!actor)
    return undefined
  // Staff carry no personal identity; nothing to add.
  if (actorKind(activity) === 'staff')
    return undefined
  const label = actorLabel(activity)
  const candidate = actor.email || actor.name
  return candidate && candidate !== label ? candidate : undefined
}

/**
 * Display names for actor names seen in loaded activities, so facet options
 * and chips (which only know `spec.actor.name`) can show people's names.
 */
export function actorDisplayNames(activities: readonly Pick<Activity, 'spec'>[]): Record<string, string> {
  const out: Record<string, string> = Object.create(null)
  for (const a of activities) {
    const actor = a.spec?.actor
    // Staff are labelled by role elsewhere; never map their names to a person.
    if (actorKind(a) === 'staff') {
      if (actor?.name)
        out[actor.name] = STAFF_DISPLAY_NAME
      continue
    }
    const name = cleanDisplayName(actor?.displayName)
    if (actor?.name && name)
      out[actor.name] = name
  }
  return out
}

/** One or two initials for the actor avatar. */
export function actorInitials(label: string): string {
  const clean = label
    .replace(/@.*$/, '')
    .replace(/[^\p{L}\p{N}\s._-]/gu, ' ')
    .trim()
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  if (parts.length === 0)
    return '?'
  if (parts.length === 1)
    return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
}
