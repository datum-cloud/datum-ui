import type { ActivityScope } from '../types'

/** Stable, serialisable identity of a scope, for request keys. */
export function activityScopeKey(scope: ActivityScope): string {
  switch (scope.type) {
    case 'project':
      return `project:${scope.projectId}`
    case 'org':
      return `org:${scope.orgId}`
    case 'user':
      return `user:${scope.userId}`
    case 'platform':
      return 'platform'
  }
}

/**
 * One path segment for a scope id. An empty id, `.` or `..` would not name a
 * resource at all: the URL would collapse onto the parent collection or a
 * different control plane once normalised (`projects//control-plane`,
 * `projects/../control-plane`). Those throw instead, before any request is
 * sent; the error carries `status: 400`, so the feed shows it at once rather
 * than retrying. Throwing is the safer choice: a path that silently resolves
 * elsewhere could read another scope's activity.
 */
function segment(id: string, what: string): string {
  if (id === '' || id === '.' || id === '..') {
    throw Object.assign(new RangeError(`Invalid activity scope: ${what} ${JSON.stringify(id)}`), { status: 400 })
  }
  return encodeURIComponent(id)
}

/**
 * Path from the API root to a scope's control plane, where the Activity API is
 * served. `platform` is the root itself. Throws for an empty id, `.` or `..`.
 */
export function activityScopePath(scope: ActivityScope): string {
  switch (scope.type) {
    case 'project':
      return `/apis/resourcemanager.miloapis.com/v1alpha1/projects/${segment(scope.projectId, 'projectId')}/control-plane`
    case 'org':
      return `/apis/resourcemanager.miloapis.com/v1alpha1/organizations/${segment(scope.orgId, 'orgId')}/control-plane`
    case 'user':
      return `/apis/iam.miloapis.com/v1alpha1/users/${segment(scope.userId, 'userId')}/control-plane`
    case 'platform':
      return ''
  }
}
