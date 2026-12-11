import type { Activity } from '../types'

/** Minimal Activity for unit tests. */
export function makeActivity(partial: {
  name: string
  summary?: string
  timestamp?: string
  changeSource?: 'human' | 'system'
  actor?: string
  kind?: string
  apiGroup?: string
  resourceName?: string
  namespace?: string
  resourceUid?: string
  resourceVersion?: string
  related?: { kind: string, name: string, uid: string }[]
  links?: Activity['spec']['links']
}): Activity {
  return {
    metadata: {
      name: partial.name,
      uid: `uid-${partial.name}`,
      creationTimestamp: partial.timestamp,
      resourceVersion: partial.resourceVersion,
    },
    spec: {
      summary: partial.summary ?? `alice updated Deployment ${partial.resourceName ?? 'web'}`,
      changeSource: partial.changeSource ?? 'human',
      actor: { type: 'user', name: partial.actor ?? 'alice@example.com' },
      resource: {
        apiGroup: partial.apiGroup ?? 'apps',
        kind: partial.kind ?? 'Deployment',
        name: partial.resourceName ?? 'web',
        namespace: partial.namespace ?? 'default',
        uid: partial.resourceUid,
      },
      related: partial.related,
      links: partial.links,
    },
  }
}

export const names = (list: readonly Activity[]) => list.map(a => a.metadata.name)

/**
 * A record from before staff became ordinary users: `actor.type` is still
 * `staff`. It should read like any other person's change.
 */
export function legacyStaffActivity(name = 'legacy'): Activity {
  const a = makeActivity({
    name,
    summary: 'jane@datum.net updated HTTPProxy api for bob@acme.dev',
    kind: 'HTTPProxy',
    resourceName: 'api',
    links: [
      { marker: 'jane@datum.net', resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: 'u-jane' }, displayName: 'Jane Staff' },
      { marker: 'HTTPProxy api', resource: { kind: 'HTTPProxy', name: 'api' } },
      { marker: 'bob@acme.dev', resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: 'u-bob' }, displayName: 'Bob' },
    ],
  })
  a.spec.actor = { type: 'staff', name: 'jane@datum.net', email: 'jane@datum.net', uid: 'u-jane', displayName: 'Jane Staff' }
  return a
}
