/**
 * Splits an activity summary into plain text and link segments using the
 * activity's `links` (each link names a `marker` substring of the summary).
 *
 * A marker is matched as a whole name, not as any substring: a link to
 * Workload `web` must not light up the first three letters of Instance
 * `web-us-east-1-0`. The activity's own resource name is emphasised the same
 * way when no link already covers it.
 *
 * Display names are structured data, never baked into the summary: the
 * server keeps the verified email in `spec.summary`, and the actor's mention
 * is a `spec.links` entry pointing at an iam User. A display name is
 * substituted ONLY on those exact link spans (never by free-text replacement),
 * and the original marker (the verified email) is kept for a tooltip. Display
 * names are self-asserted: render them as plain text. They are capped here.
 */
import type { Activity, ActivityLink, ResourceRef } from '../types'
import type { ActorDisplayOptions } from './actor-kind'
import { actorKind, controllerName, serviceAccountName, SYSTEM_ACTOR_LABEL } from './actor-kind'

export type SummarySegment
  = | { type: 'text', text: string }
    | {
      type: 'link'
      /** What to show: a display name for User links when known, else the marker. */
      text: string
      /** The exact summary text the link covers (for a User, the verified email). */
      marker: string
      /** `text` is a display name substituted for `marker`. */
      substituted: boolean
      /** Set when `text` is "You" / "you" for the viewer (`currentUserSegments`): the name it replaced. */
      replaced?: string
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
  if (actor?.name && marker === actor.name) {
    const name = cleanDisplayName(actor.displayName)
    if (name)
      return { text: name, substituted: true }
  }
  return { text: marker, substituted: false }
}

const NAME_CHAR = /[\p{L}\p{N}_-]/u

function isNameChar(char: string | undefined): boolean {
  return char !== undefined && NAME_CHAR.test(char)
}

/**
 * Whether the text at `index` carries on a resource name: a letter, a digit,
 * `-` or `_`, or a `.` sitting between two of those (the dot in `acme.dev`,
 * but not the full stop that ends a sentence).
 */
function continuesName(text: string, index: number): boolean {
  const char = text[index]
  if (isNameChar(char))
    return true
  return char === '.' && isNameChar(text[index - 1]) && isNameChar(text[index + 1])
}

/** The span stands alone as a name: nothing before or after it continues one. */
function atTokenBoundary(text: string, start: number, end: number): boolean {
  return !continuesName(text, start - 1) && !continuesName(text, end)
}

interface PlacedSpan { start: number, end: number, link: ActivityLink }

/**
 * Where a marker sits in the summary: its first occurrence that stands alone
 * as a name and overlaps nothing already placed. `strict` stops there;
 * otherwise a marker with no such occurrence (one the server cut mid-word)
 * falls back to its first free occurrence.
 */
function placeMarker(summary: string, marker: string, placed: readonly PlacedSpan[], strict: boolean): { start: number, end: number } | undefined {
  let fallback: { start: number, end: number } | undefined
  for (let start = summary.indexOf(marker); start >= 0; start = summary.indexOf(marker, start + 1)) {
    const end = start + marker.length
    if (placed.some(p => start < p.end && end > p.start))
      continue
    if (atTokenBoundary(summary, start, end))
      return { start, end }
    fallback ??= { start, end }
  }
  return strict ? undefined : fallback
}

function sameResource(a: ResourceRef | undefined, b: ResourceRef | undefined): boolean {
  if (!a || !b)
    return false
  if (a.uid && b.uid)
    return a.uid === b.uid
  // Links often leave the namespace out; only a stated difference counts.
  const namespaces = !a.namespace || !b.namespace || a.namespace === b.namespace
  return !!a.name && a.name === b.name && (a.kind ?? '') === (b.kind ?? '') && namespaces
}

export function summarySegments(activity: Pick<Activity, 'spec'>): SummarySegment[] {
  const summary = activity.spec?.summary ?? ''
  const links = (activity.spec?.links ?? []).filter(l => l.marker)
  if (!summary)
    return []

  // The activity's own resource is a mention too, even when the server sent
  // no link for it: emphasise its name, and let it resolve like any link.
  const resource = activity.spec?.resource
  const own = resource?.name && !links.some(l => sameResource(l.resource, resource))
    ? { marker: resource.name, resource }
    : undefined

  // Longest marker first, so "HTTPProxy api-gateway" wins over a nested
  // "api-gateway" and an instance's name over the workload name it starts with.
  const candidates = [...links.map(link => ({ link, strict: false })), ...(own ? [{ link: own, strict: true }] : [])]
    .sort((a, b) => b.link.marker.length - a.link.marker.length)
  const placed: PlacedSpan[] = []
  for (const { link, strict } of candidates) {
    const span = placeMarker(summary, link.marker, placed, strict)
    if (span)
      placed.push({ ...span, link })
  }
  placed.sort((a, b) => a.start - b.start)

  const out: SummarySegment[] = []
  let cursor = 0
  for (const p of placed) {
    if (p.start > cursor)
      out.push({ type: 'text', text: summary.slice(cursor, p.start) })
    const marker = summary.slice(p.start, p.end)
    const { text, substituted } = linkDisplayText(p.link, marker, activity.spec?.actor)
    out.push({ type: 'link', text, marker, substituted, link: p.link })
    cursor = p.end
  }
  if (cursor < summary.length)
    out.push({ type: 'text', text: summary.slice(cursor) })
  return out
}

/** A summary split where it names its actor first, as policy templates write it. */
export interface LeadingActor {
  /** The actor as shown at the start of the sentence. */
  name: string
  /** The first segment is the actor's own link span (a User link), not plain text. */
  linked: boolean
  /** Everything after the name. The first segment, when text, still starts with its space. */
  rest: SummarySegment[]
}

/**
 * Whether the summary opens with the activity's own actor, and what follows.
 * The opening counts when it is the actor's link span, or text starting with
 * the actor's name, email or display name. Anything else (a sentence that
 * starts with the resource, say) returns undefined and should be shown whole.
 */
export function splitLeadingActor(
  activity: Pick<Activity, 'spec'>,
  segments: SummarySegment[] = summarySegments(activity),
  options: ActorDisplayOptions = {},
): LeadingActor | undefined {
  const first = segments[0]
  const actor = activity.spec?.actor
  if (!first || !actor)
    return undefined
  const label = actorLabel(activity, options)
  const ownName = actorLabel(activity, { systemDetails: true })
  const names = [actor.name, actor.email, cleanDisplayName(actor.displayName), ownName].filter((v): v is string => !!v)
  if (first.type === 'link') {
    if (names.includes(first.marker) || names.includes(first.replaced ?? first.text))
      return { name: label === ownName ? first.text : label, linked: true, rest: segments.slice(1) }
    return undefined
  }
  // Longest first, so an email wins over a name it starts with.
  for (const name of [...new Set(names)].sort((a, b) => b.length - a.length)) {
    if (first.text !== name && !first.text.startsWith(`${name} `))
      continue
    const after = first.text.slice(name.length)
    return {
      name: label,
      linked: false,
      rest: after ? [{ type: 'text', text: after }, ...segments.slice(1)] : segments.slice(1),
    }
  }
  return undefined
}

/** "deleted Secret tls-cert" → "Deleted Secret tls-cert": a sentence that lost its subject. */
export function capitalizeSentence(text: string): string {
  const trimmed = text.trimStart()
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

/** The summary as displayed (with display-name substitutions), as plain text. */
export function summaryDisplayText(activity: Pick<Activity, 'spec'>): string {
  return summarySegments(activity).map(s => s.text).join('')
}

/**
 * An actor name at a glance, when the name is all there is to go on (a
 * filter option, a chip): "system:serviceaccount:ns:name" → "name",
 * "compute.datumapis.com/instance-controller" → "instance-controller".
 * Other names (emails) are unchanged.
 */
export function shortActorName(name: string | undefined): string {
  if (!name)
    return 'Unknown'
  if (name.startsWith('system:serviceaccount:'))
    return name.split(':').pop() || name
  return name.includes('/') ? controllerName(name) : name
}

/**
 * Visible name for an actor: the server-populated display name, else the
 * (shortened) actor name, usually the email for people.
 */
export function actorLabel(activity: Pick<Activity, 'spec'>, options: ActorDisplayOptions = {}): string {
  const actor = activity.spec?.actor
  const kind = actorKind(activity)
  if (kind === 'system' && !options.systemDetails)
    return SYSTEM_ACTOR_LABEL
  if (!actor)
    return 'Unknown'
  if (kind === 'serviceaccount')
    return serviceAccountName(actor.name)
  return cleanDisplayName(actor.displayName) || shortActorName(actor.name)
}

/**
 * Secondary identity for tooltips / muted text: the email (or raw name) when
 * it isn't already the visible label. Undefined when there's nothing to add.
 */
export function actorSecondary(activity: Pick<Activity, 'spec'>, options: ActorDisplayOptions = {}): string | undefined {
  const actor = activity.spec?.actor
  if (!actor || (actorKind(activity) === 'system' && !options.systemDetails))
    return undefined
  const label = actorLabel(activity, options)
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
