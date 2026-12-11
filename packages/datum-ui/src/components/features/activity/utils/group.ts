/**
 * Grouping for a feed: calendar-day sections, optionally grouped by resource
 * within each day.
 */
import type { Activity, ResourceRef } from '../types'
import { format, isToday, isValid, isYesterday } from 'date-fns'

export interface ActivityResourceGroup {
  key: string
  resource: ResourceRef
  displayName: string
  /** Newest first. */
  activities: Activity[]
  latestTimestamp?: string
}

export interface ActivityDaySection<T> {
  key: string
  label: string
  items: T[]
}

/** Resource identity: UID when present, otherwise apiGroup/kind/namespace/name. */
export function resourceKey(resource: ResourceRef | undefined): string {
  if (!resource)
    return 'unknown'
  if (resource.uid)
    return resource.uid
  return `${resource.apiGroup ?? ''}/${resource.kind ?? ''}/${resource.namespace ?? ''}/${resource.name ?? ''}`
}

/**
 * Prefer a summary link that refers to the activity's own resource (not the
 * first link, which is often the actor); otherwise the resource name.
 */
export function resourceDisplayName(activity: Activity): string {
  const resource = activity.spec?.resource
  const match = activity.spec?.links?.find((link) => {
    const linked = link.resource
    if (!linked || !resource)
      return false
    if (resource.uid && linked.uid)
      return linked.uid === resource.uid
    return Boolean(resource.name) && linked.name === resource.name
  })
  return match?.displayName || resource?.name || 'Unknown resource'
}

function ms(ts?: string): number {
  return ts ? Date.parse(ts) : Number.NaN
}

function newestFirst(a?: string, b?: string): number {
  const am = ms(a)
  const bm = ms(b)
  const av = !Number.isNaN(am)
  const bv = !Number.isNaN(bm)
  if (av && bv)
    return bm - am
  if (av)
    return -1
  if (bv)
    return 1
  return 0
}

/** Group by resource; groups sorted by their latest activity, newest first. */
export function groupByResource(activities: readonly Activity[]): ActivityResourceGroup[] {
  const map = new Map<string, Activity[]>()
  for (const activity of activities) {
    const key = resourceKey(activity.spec?.resource)
    const list = map.get(key)
    if (list)
      list.push(activity)
    else
      map.set(key, [activity])
  }
  const groups: ActivityResourceGroup[] = []
  for (const [key, items] of map) {
    const sorted = [...items].sort((a, b) => newestFirst(a.metadata?.creationTimestamp, b.metadata?.creationTimestamp))
    const head = sorted[0]!
    groups.push({
      key,
      resource: head.spec.resource,
      displayName: resourceDisplayName(head),
      activities: sorted,
      latestTimestamp: head.metadata?.creationTimestamp,
    })
  }
  return groups.sort((a, b) => newestFirst(a.latestTimestamp, b.latestTimestamp))
}

/** Calendar day of a timestamp: Today, Yesterday, or `12 Nov` (with the year once it isn't this year; local time). */
export function dayBucket(ts: string | undefined): { key: string, label: string } {
  const t = ms(ts)
  const date = new Date(t)
  if (Number.isNaN(t) || !isValid(date))
    return { key: 'unknown', label: 'Unknown date' }
  if (isToday(date))
    return { key: 'today', label: 'Today' }
  if (isYesterday(date))
    return { key: 'yesterday', label: 'Yesterday' }
  return { key: format(date, 'yyyy-MM-dd'), label: format(date, date.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy') }
}

/**
 * Bucket items into calendar days, keeping input order within a day and
 * first-seen order across days. Unknown dates go last.
 */
export function bucketByDay<T>(items: readonly T[], timestamp: (item: T) => string | undefined): ActivityDaySection<T>[] {
  const sections: ActivityDaySection<T>[] = []
  const index = new Map<string, ActivityDaySection<T>>()
  let unknown: ActivityDaySection<T> | undefined
  for (const item of items) {
    const { key, label } = dayBucket(timestamp(item))
    if (key === 'unknown') {
      unknown ??= { key, label, items: [] }
      unknown.items.push(item)
      continue
    }
    let section = index.get(key)
    if (!section) {
      section = { key, label, items: [] }
      index.set(key, section)
      sections.push(section)
    }
    section.items.push(item)
  }
  if (unknown)
    sections.push(unknown)
  return sections
}

/** Day sections of resource groups, each group placed on its latest day. */
export function groupByDayAndResource(activities: readonly Activity[]): ActivityDaySection<ActivityResourceGroup>[] {
  return bucketByDay(groupByResource(activities), g => g.latestTimestamp)
}

/** Day sections of individual activities. */
export function groupByDay(activities: readonly Activity[]): ActivityDaySection<Activity>[] {
  return bucketByDay(activities, a => a.metadata?.creationTimestamp)
}
