/**
 * How to present an actor: people, Datum staff, Milo service accounts and
 * automation each get their own avatar, name and type label.
 */
import type { Activity } from '../types'

export type ActorKind = 'person' | 'staff' | 'serviceaccount' | 'system'

export function actorKind(activity: Pick<Activity, 'spec'>): ActorKind {
  const actor = activity.spec?.actor
  const type = actor?.type
  if (type === 'staff')
    return 'staff'
  if (type === 'serviceaccount' || type === 'machine account' || actor?.name?.startsWith('system:serviceaccount:'))
    return 'serviceaccount'
  if (type === 'controller' || type === 'system')
    return 'system'
  if (type === 'user')
    return 'person'
  return activity.spec?.changeSource === 'system' ? 'system' : 'person'
}

/** "deployer@acme.iam.datumapis.com" → "deployer"; "system:serviceaccount:ns:x" → "x". */
export function serviceAccountName(username: string): string {
  if (username.startsWith('system:serviceaccount:'))
    return username.split(':').pop() || username
  const at = username.indexOf('@')
  return at > 0 ? username.slice(0, at) : username
}

/** The actor type as shown in a detail view. */
export function actorTypeLabel(activity: Pick<Activity, 'spec'>): string {
  switch (actorKind(activity)) {
    case 'staff':
      return 'Datum staff'
    case 'serviceaccount':
      return 'Service account'
    case 'system':
      return 'System'
    default:
      return 'User'
  }
}

/** How Datum staff are always shown, whatever the record carries. */
export const STAFF_DISPLAY_NAME = 'Datum Support'

/**
 * The actor's identifying strings (name, email, uid) when the actor is Datum
 * staff, so the UI can keep them off screen even if the server leaks one.
 * Empty for everyone else.
 */
export function staffIdentities(activity: Pick<Activity, 'spec'>): Set<string> {
  const out = new Set<string>()
  if (actorKind(activity) !== 'staff')
    return out
  const actor = activity.spec?.actor
  for (const value of [actor?.name, actor?.email, actor?.uid, actor?.displayName]) {
    if (value && value !== STAFF_DISPLAY_NAME)
      out.add(value)
  }
  return out
}

/** Disclosure shown for staff access (tooltip and detail view). */
export const STAFF_DISCLOSURE
  = 'A Datum team member accessed this organization\'s resources. Datum keeps the individual\'s identity in its internal audit log.'
