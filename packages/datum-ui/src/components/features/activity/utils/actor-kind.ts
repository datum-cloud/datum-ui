/**
 * How to present an actor: people, Milo service accounts and automation each
 * get their own mark, name and type label.
 */
import type { Activity } from '../types'

export type ActorKind = 'person' | 'serviceaccount' | 'system'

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
export function actorTypeLabel(activity: Pick<Activity, 'spec'>): string {
  switch (actorKind(activity)) {
    case 'serviceaccount':
      return 'Service account'
    case 'system':
      return 'System'
    default:
      return 'User'
  }
}
