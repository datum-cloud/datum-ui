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
 * Path from the API root to a scope's control plane, where the Activity API is
 * served. `platform` is the root itself.
 */
export function activityScopePath(scope: ActivityScope): string {
  switch (scope.type) {
    case 'project':
      return `/apis/resourcemanager.miloapis.com/v1alpha1/projects/${encodeURIComponent(scope.projectId)}/control-plane`
    case 'org':
      return `/apis/resourcemanager.miloapis.com/v1alpha1/organizations/${encodeURIComponent(scope.orgId)}/control-plane`
    case 'user':
      return `/apis/iam.miloapis.com/v1alpha1/users/${encodeURIComponent(scope.userId)}/control-plane`
    case 'platform':
      return ''
  }
}
