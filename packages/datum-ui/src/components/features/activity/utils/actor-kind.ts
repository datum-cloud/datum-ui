/**
 * How to present an actor: people, Milo service accounts and automation each
 * get their own mark, name and type label.
 */
import type { Activity } from '../types'

export type ActorKind = 'person' | 'serviceaccount' | 'system'

/**
 * How much of the platform's own automation to show. Off (the default), every
 * controller is "Datum" and its internal name (`networking.datumapis.com/
 * network-services-operator`) is never shown; staff tools turn it on.
 */
export interface ActorDisplayOptions {
  systemDetails?: boolean
}

/** Who platform automation is, to the people using the platform. */
export const SYSTEM_ACTOR_LABEL = 'Datum'
/** What platform automation did, in a tooltip or the detail. */
export const SYSTEM_ACTOR_DESCRIPTION = 'Automatic change'

/**
 * Whether an actor name, with only the name to go on (a filter option, a
 * chip), is platform automation: a name loaded activities mark as automation
 * (`known`, from `systemActorNames`), a controller registered under an API
 * group ("compute.datumapis.com/instance-controller") or a `system:` user
 * other than a service account. People and service accounts are emails.
 */
export function isSystemActorName(name: string, known?: ReadonlySet<string>): boolean {
  if (known?.has(name))
    return true
  if (name.startsWith('system:'))
    return !name.startsWith('system:serviceaccount:')
  return name.includes('/') && !name.includes('@')
}

export function actorKind(activity: Pick<Activity, 'spec'>): ActorKind {
  const actor = activity.spec?.actor
  const type = actor?.type
  if (type === 'serviceaccount' || type === 'machine account' || actor?.name?.startsWith('system:serviceaccount:'))
    return 'serviceaccount'
  if (type === 'controller' || type === 'system')
    return 'system'
  if (type === 'user')
    return 'person'
  return activity.spec?.changeSource === 'system' ? 'system' : 'person'
}

/**
 * Actor names that loaded activities mark as automation (`actorKind` is
 * `system`), so a name like `gateway-controller` that the pattern in
 * `isSystemActorName` can't recognise still reads "Datum" in filter options
 * and chips, as it does in rows.
 */
export function systemActorNames(activities: readonly Pick<Activity, 'spec'>[]): Set<string> {
  const out = new Set<string>()
  for (const activity of activities) {
    const name = activity.spec?.actor?.name
    if (name && actorKind(activity) === 'system')
      out.add(name)
  }
  return out
}

/**
 * Who a row is by, for threading and folding. Without `systemDetails` every
 * controller is one actor ("Datum"), so two controllers don't make two
 * stacked "Datum" threads and their identical changes fold together.
 */
export function actorGroupKey(activity: Pick<Activity, 'spec'>, options: ActorDisplayOptions = {}): string {
  if (!options.systemDetails && actorKind(activity) === 'system')
    return 'system:'
  const actor = activity.spec?.actor
  return `${actor?.type ?? ''}:${actor?.uid || actor?.name || ''}`
}

/** "deployer@acme.iam.datumapis.com" → "deployer"; "system:serviceaccount:ns:x" → "x". */
export function serviceAccountName(username: string): string {
  if (username.startsWith('system:serviceaccount:'))
    return username.split(':').pop() || username
  const at = username.indexOf('@')
  return at > 0 ? username.slice(0, at) : username
}

/**
 * "compute.datumapis.com/instance-controller" → "instance-controller": a
 * controller's own name, without the API group it is registered under.
 * Names without a path are unchanged.
 */
export function controllerName(name: string): string {
  return name.split('/').filter(Boolean).pop() || name
}

/** The actor type as shown in a detail view. */
export function actorTypeLabel(activity: Pick<Activity, 'spec'>, options: ActorDisplayOptions = {}): string {
  switch (actorKind(activity)) {
    case 'serviceaccount':
      return 'Service account'
    case 'system':
      return options.systemDetails ? 'System' : SYSTEM_ACTOR_DESCRIPTION
    default:
      return 'User'
  }
}
