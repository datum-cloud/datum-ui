'use client'

import type { ReactNode } from 'react'
import type { Activity, ResourceRef } from '../types'
import type { ActivityFilterTarget } from './filter-actions'
import { useState } from 'react'
import { useCopyToClipboard } from '../../../../hooks/use-copy-to-clipboard'
import { cn } from '../../../../utils/cn'
import { Button } from '../../../base/button'
import { Sheet } from '../../../base/sheet'
import { Skeleton } from '../../../base/skeleton'
import { CopyStateIcon } from '../../_shared'
import { DateTime } from '../../date-time'
import { useActivityClock } from '../hooks/use-activity-clock'
import { actorKind, actorTypeLabel } from '../utils/actor-kind'
import { compactTimeAgo, exactTime } from '../utils/compact-time'
import { CURRENT_USER_LABELS, isCurrentUserActor, summaryPlainText } from '../utils/current-user'
import { INTERFACE_DISCLAIMER, interfaceLabel } from '../utils/interface'
import { actorLabel, actorSecondary } from '../utils/summary'
import { ActivityActor } from './actor'
import { ActivityChanges } from './changes'
import { useActivity, useActivityStable, useRegisterPart } from './context'
import { ActivityValueMenu } from './filter-actions'
import { ActivityResourceName, ActivitySummaryText } from './parts'
import { ActivityRawObject } from './raw-object'

function Field({ label, menu, children }: { label: string, menu?: ReactNode, children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2 text-sm">
      <dt className="text-muted-foreground w-20 shrink-0">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
      {menu && <div className="-my-0.5 shrink-0">{menu}</div>}
    </div>
  )
}

function resourceDetails(resource: ResourceRef): string {
  return [resource.apiGroup || 'core', resource.apiVersion, resource.namespace && `ns/${resource.namespace}`]
    .filter(Boolean)
    .join(' · ')
}

/** A quiet "(you)" for after the actor's name, when the actor is the viewer. The name itself stays. */
function YouAside({ activity, className }: { activity: Activity, className?: string }) {
  const { currentUser } = useActivityStable()
  if (!isCurrentUserActor(activity, currentUser))
    return null
  return <span className={cn('text-muted-foreground', className)} data-slot="activity-detail-you">{` ${CURRENT_USER_LABELS.aside}`}</span>
}

/** Who did it and exactly when: the line under the sentence. */
function Byline({ activity, className }: { activity: Activity, className?: string }) {
  const now = useActivityClock()
  const ts = activity.metadata?.creationTimestamp
  const ago = compactTimeAgo(ts, now)
  const { showSystemDetails: systemDetails } = useActivityStable()
  return (
    <div className={cn('text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm', className)} data-slot="activity-detail-byline">
      <ActivityActor activity={activity} />
      <span className="text-foreground truncate" data-slot="activity-detail-actor">{actorLabel(activity, { systemDetails })}</span>
      {/* Half the row's gap: it belongs to the name. */}
      <YouAside activity={activity} className="-ml-1" />
      {ts && (
        <>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            <DateTime date={ts} variant="absolute" format="d MMM yyyy, HH:mm:ss" tooltip="detailed" />
            {ago && ` (${ago})`}
          </span>
        </>
      )}
    </div>
  )
}

/** What both detail layouts show, worked out once. */
function detailFacts(activity: Activity, actions: boolean, systemDetails: boolean) {
  const { spec } = activity
  const source = spec?.source
  const origin = spec?.origin
  const sourceText = [
    origin && (origin.type === 'event' ? 'Kubernetes event' : 'Audit log'),
    source?.planeType && `${source.planeType} plane`,
    source?.cluster,
    source?.region,
    source?.city,
  ].filter(Boolean).join(' · ')
  // Automation is one "Datum" unless staff asked for detail; a filter by one
  // controller's name would contradict that, so offer none.
  const hideSystem = !systemDetails && actorKind(activity) === 'system'
  const actorTargets: ActivityFilterTarget[] = actions && spec?.actor?.name && !hideSystem
    ? [{ field: 'actors', value: spec.actor.name, noun: 'actor' }]
    : []
  const resourceTargets: ActivityFilterTarget[] = actions
    ? [
        ...(spec?.resource?.kind ? [{ field: 'kinds', value: spec.resource.kind, noun: 'resource type' } as const] : []),
        ...(spec?.resource?.name ? [{ field: 'names', value: spec.resource.name, noun: 'resource' } as const] : []),
      ]
    : []
  return {
    origin,
    sourceText,
    related: spec?.related ?? [],
    iface: interfaceLabel(spec?.interface, { forDetail: true, systemDetails }),
    actorTargets,
    resourceTargets,
  }
}

function Related({ activity, related }: { activity: Activity, related: readonly ResourceRef[] }) {
  if (related.length === 0)
    return null
  return (
    <section className="flex flex-col gap-2" data-slot="activity-related">
      <h4 className="text-sm font-medium">Related</h4>
      <ul className="flex flex-col gap-1.5">
        {related.map(r => (
          <li key={r.uid || `${r.kind}/${r.namespace}/${r.name}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <ActivityResourceName resource={r} activity={activity} />
            <span className="text-muted-foreground text-xs">{resourceDetails(r)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export interface ActivityDetailContentProps {
  activity: Activity
  /** Show the "Raw object" section (staff and provider surfaces only). Default false. */
  rawObject?: boolean
  /** A ⋯ menu beside the actor and resource to filter by them. Default: when filters are on screen. */
  filterActions?: boolean
  /** The sentence and the actor / time line above the fields. Default true; the sheet shows them in its header instead. */
  summary?: boolean
  className?: string
}

/**
 * Everything about one activity: the sentence, who and when, then actor,
 * resource, interface and source as compact key/values, the field changes
 * as a Before / After table, related resources, and (opt-in) the raw
 * object. `Activity.Detail` shows it in a sheet; render it yourself to put a
 * detail anywhere else.
 */
export function ActivityDetailContent({
  activity,
  rawObject = false,
  filterActions,
  summary = true,
  className,
}: ActivityDetailContentProps) {
  const { mounted } = useActivity()
  const { showSystemDetails: systemDetails } = useActivityStable()
  const { spec } = activity
  const { origin, sourceText, related, iface, actorTargets, resourceTargets } = detailFacts(activity, filterActions ?? mounted.filters, systemDetails)

  return (
    <div className={cn('flex flex-col gap-5', className)} data-slot="activity-detail-content">
      {summary && (
        <div className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed"><ActivitySummaryText activity={activity} /></p>
          <Byline activity={activity} />
        </div>
      )}
      <dl className="divide-y border-y">
        <Field label="Actor" menu={<ActivityValueMenu label="Filter by this actor" targets={actorTargets} />}>
          <span className="block truncate">
            {actorLabel(activity, { systemDetails })}
            <YouAside activity={activity} />
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            {[actorSecondary(activity, { systemDetails }), actorTypeLabel(activity, { systemDetails })].filter(Boolean).join(' · ')}
          </span>
        </Field>
        {spec?.resource && (
          <Field label="Resource" menu={<ActivityValueMenu label="Filter by this resource" targets={resourceTargets} />}>
            <ActivityResourceName resource={spec.resource} activity={activity} />
            <span className="text-muted-foreground block truncate text-xs">{resourceDetails(spec.resource)}</span>
          </Field>
        )}
        {iface && (
          <Field label="Interface">
            <span className="block" data-slot="activity-interface">{iface}</span>
            <span className="text-muted-foreground block text-xs">{INTERFACE_DISCLAIMER}</span>
          </Field>
        )}
        {sourceText && (
          <Field label="Source">
            <span className="block">{sourceText}</span>
            {origin?.id && <span className="text-muted-foreground block font-mono text-xs break-all">{origin.id}</span>}
          </Field>
        )}
      </dl>

      <ActivityChanges changes={spec?.changes ?? []} />

      <Related activity={activity} related={related} />

      {rawObject && <ActivityRawObject activity={activity} className="border-t pt-4" />}
    </div>
  )
}

function InlineField({ label, menu, children }: { label: string, menu?: ReactNode, children: ReactNode }) {
  return (
    // Label beside the value; above it where there is no room for two columns.
    <div className="relative flex flex-col gap-x-4 sm:flex-row sm:items-start">
      <dt className="text-muted-foreground shrink-0 text-xs sm:w-24 sm:text-sm">{label}</dt>
      <dd className="min-w-0 flex-1 break-words max-sm:pr-7">{children}</dd>
      {menu && <div className="shrink-0 max-sm:absolute max-sm:top-0 max-sm:right-0 sm:-my-0.5">{menu}</div>}
    </div>
  )
}

/** An id in monospace with a button that copies it. */
function CopyableId({ value, label }: { value: string, label: string }) {
  const [copied, copy] = useCopyToClipboard()
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <span className="font-mono text-xs break-all">{value}</span>
      <Button
        type="secondary"
        theme="borderless"
        size="icon"
        className="text-muted-foreground hover:text-foreground size-6 shrink-0"
        aria-label={label}
        onClick={() => copy(value)}
      >
        <CopyStateIcon copied={copied} size={13} />
      </Button>
    </span>
  )
}

export interface ActivityInlineDetailProps {
  activity: Activity
  /** Show the "Raw object" section (staff and provider surfaces only). Default false. */
  rawObject?: boolean
  /** A ⋯ menu beside the actor and resource to filter by them. Default: when filters are on screen. */
  filterActions?: boolean
  /** For the row's `aria-controls`. */
  id?: string
  className?: string
}

/**
 * The detail of one activity for showing in place, beneath its row: a
 * compact list (the exact time with its zone, the actor, the interface, the
 * resource, where the record came from and its id, with a copy button), then
 * the field changes, related resources and (opt-in) the raw object. A feed
 * with `detail="inline"` renders it; the sheet (`Activity.Detail`) shows the
 * same facts with more room.
 */
export function ActivityInlineDetail({ activity, rawObject = false, filterActions, id, className }: ActivityInlineDetailProps) {
  const { mounted } = useActivity()
  const { showSystemDetails: systemDetails } = useActivityStable()
  const now = useActivityClock()
  const { spec } = activity
  const { origin, sourceText, related, iface, actorTargets, resourceTargets } = detailFacts(activity, filterActions ?? mounted.filters, systemDetails)
  const ts = activity.metadata?.creationTimestamp
  const ago = compactTimeAgo(ts, now)
  const display = { systemDetails }
  const actorMeta = [actorSecondary(activity, display), actorTypeLabel(activity, display)].filter(Boolean).join(' · ')

  return (
    <section
      id={id}
      aria-label="Event details"
      data-slot="activity-inline-detail"
      className={cn('flex flex-col gap-4 border-l py-1 pl-4', className)}
    >
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-medium">Event details</h4>
        <dl className="flex flex-col gap-1.5 text-sm">
          {ts && (
            <InlineField label="Time">
              <time dateTime={ts} className="tabular-nums">{exactTime(ts)}</time>
              {ago && <span className="text-muted-foreground">{` (${ago})`}</span>}
            </InlineField>
          )}
          <InlineField label="Actor" menu={<ActivityValueMenu label="Filter by this actor" targets={actorTargets} />}>
            <span data-slot="activity-detail-actor">{actorLabel(activity, display)}</span>
            <YouAside activity={activity} />
            {actorMeta && <span className="text-muted-foreground">{` · ${actorMeta}`}</span>}
          </InlineField>
          {iface && (
            <InlineField label="Interface">
              <span data-slot="activity-interface">{iface}</span>
              <span className="text-muted-foreground">{` · ${INTERFACE_DISCLAIMER}`}</span>
            </InlineField>
          )}
          {spec?.resource && (
            <InlineField label="Resource" menu={<ActivityValueMenu label="Filter by this resource" targets={resourceTargets} />}>
              <ActivityResourceName resource={spec.resource} activity={activity} />
              <span className="text-muted-foreground">{` · ${resourceDetails(spec.resource)}`}</span>
            </InlineField>
          )}
          {sourceText && <InlineField label="Source">{sourceText}</InlineField>}
          {origin?.id && (
            <InlineField label="Event ID">
              <CopyableId value={origin.id} label="Copy event ID" />
            </InlineField>
          )}
        </dl>
      </div>

      <ActivityChanges changes={spec?.changes ?? []} />

      <Related activity={activity} related={related} />

      {rawObject && <ActivityRawObject activity={activity} />}
    </section>
  )
}

export interface ActivityDetailProps {
  /** Show the "Raw object" section. Staff and provider surfaces only. Default false. */
  rawObject?: boolean
  /** A ⋯ menu beside the actor and resource to filter by them. Default: when filters are on screen. */
  filterActions?: boolean
  className?: string
}

/**
 * A right-hand sheet with the open activity (`selectedName`): the sentence
 * as its title, who and when beneath, then the detail. It finds the activity
 * in the loaded list, or looks it up by name for a shared link, and says so
 * when it can't be found. While mounted, rows become clickable.
 */
export function ActivityDetail({ rawObject = false, filterActions, className }: ActivityDetailProps) {
  useRegisterPart('detail')
  const { selectedName, selectedActivity, selectedStatus, selectActivity } = useActivity()
  const { currentUser, showSystemDetails: systemDetails } = useActivityStable()
  const open = selectedName !== null

  // Keep the last activity on screen while the sheet slides out, so it
  // doesn't close empty ("previous value" pattern, no effect).
  const [last, setLast] = useState<Activity | null>(selectedActivity)
  if (selectedActivity && selectedActivity !== last)
    setLast(selectedActivity)
  const shown = selectedActivity ?? (open ? null : last)

  return (
    <Sheet open={open} onOpenChange={next => !next && selectActivity(null)}>
      <Sheet.Content
        side="right"
        className={cn('w-full gap-0 overflow-y-auto p-0 sm:max-w-lg', className)}
        data-slot="activity-detail"
      >
        {shown
          ? (
              <>
                <Sheet.Header className="gap-2 px-5 pt-5 pr-12 pb-4">
                  <Sheet.Title className="text-base leading-snug font-normal" aria-label={summaryPlainText(shown, { currentUser, systemDetails }) || 'Activity'}>
                    <ActivitySummaryText activity={shown} />
                  </Sheet.Title>
                  <Sheet.Description asChild>
                    <div><Byline activity={shown} /></div>
                  </Sheet.Description>
                </Sheet.Header>
                <div className="px-5 pb-6">
                  <ActivityDetailContent activity={shown} rawObject={rawObject} filterActions={filterActions} summary={false} />
                </div>
              </>
            )
          : selectedStatus === 'not-found'
            ? (
                <Sheet.Header className="px-5 pt-5 pr-12">
                  <Sheet.Title className="text-base">Activity not found</Sheet.Title>
                  <Sheet.Description>
                    It may be older than the retention window, or you may not have access to it.
                  </Sheet.Description>
                </Sheet.Header>
              )
            : (
                <>
                  <Sheet.Header className="px-5 pt-5 pr-12">
                    <Sheet.Title className="text-base">Activity</Sheet.Title>
                    <Sheet.Description>Loading…</Sheet.Description>
                  </Sheet.Header>
                  <div className="flex flex-col gap-3 px-5 pb-6" role="status" aria-label="Loading activity">
                    <Skeleton className="h-4 w-4/5 rounded-sm" />
                    <Skeleton className="h-4 w-1/2 rounded-sm" />
                    <Skeleton className="h-24 w-full rounded-sm" />
                  </div>
                </>
              )}
      </Sheet.Content>
    </Sheet>
  )
}
