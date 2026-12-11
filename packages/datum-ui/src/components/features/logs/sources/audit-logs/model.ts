/**
 * Audit events as `LogEntry` rows, and the explorer's filters as the CEL an
 * `AuditLogQuery` takes. Every value goes through `celString`, so nothing a
 * reader picks or types can leave its string literal. The free-form CEL
 * filter is ANDed in only when its parentheses balance outside string
 * literals, so it can't close the clauses around it.
 *
 * Fields the server filters on (internal/cel/filter.go in milo-os/activity):
 * auditID, verb, requestReceivedTimestamp, objectRef.{namespace, resource,
 * name, apiGroup}, user.{username, uid}, responseStatus.code.
 */
import type { LogEntry, LogFacet, LogFilters } from '../../types'
import type { SourceFacetsResult } from '../shared/types'
import type { AuditEvent } from './types'
import { celString } from '../../../activity/utils/cel'
import { isoToNs } from '../shared/time'

/** Filter names (`LogFilters` keys and URL `filter=` names). */
export const AUDIT_LOG_FILTER_FIELDS = ['verb', 'status', 'resource', 'api_group', 'namespace', 'user'] as const
export type AuditLogFilterField = (typeof AUDIT_LOG_FILTER_FIELDS)[number]

export const AUDIT_LOG_FILTER_LABELS: Record<AuditLogFilterField, string> = {
  verb: 'Verb',
  status: 'Status',
  resource: 'Resource',
  api_group: 'API group',
  namespace: 'Namespace',
  user: 'User',
}

/** `AuditLogFacetsQuery` field per filter. Status is counted by code, then grouped into classes. */
export const AUDIT_LOG_FACET_PATHS: Record<AuditLogFilterField, string> = {
  verb: 'verb',
  status: 'responseStatus.code',
  resource: 'objectRef.resource',
  api_group: 'objectRef.apiGroup',
  namespace: 'objectRef.namespace',
  user: 'user.username',
}

const CEL_PATHS: Record<Exclude<AuditLogFilterField, 'status'>, string> = {
  verb: 'verb',
  resource: 'objectRef.resource',
  api_group: 'objectRef.apiGroup',
  namespace: 'objectRef.namespace',
  user: 'user.username',
}

/** The core API group has no name; it is listed and filtered as `core`. */
export const CORE_API_GROUP = 'core'

/** Response status classes offered by the Status filter. */
export const AUDIT_STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const
export type AuditStatusClass = (typeof AUDIT_STATUS_CLASSES)[number]

/** Longest value kept from filters, search and the CEL box. */
const MAX_VALUE_LENGTH = 512
/** Longest free-form CEL filter accepted. */
export const MAX_AUDIT_CEL_LENGTH = 2000

// --- reading an audit event -------------------------------------------------------

export type AuditActorKind = 'user' | 'serviceaccount' | 'system'

const SERVICE_ACCOUNT = /^system:serviceaccount:([^:]+):(.+)$/

/**
 * Who made the request: a Kubernetes service account
 * (`system:serviceaccount:<namespace>:<name>`), another `system:` identity
 * (a control-plane component or node), or a person.
 */
export function auditActor(username: string | undefined): { kind: AuditActorKind, label: string } {
  if (!username)
    return { kind: 'system', label: 'unknown' }
  const sa = SERVICE_ACCOUNT.exec(username)
  if (sa)
    return { kind: 'serviceaccount', label: `${sa[1]}/${sa[2]}` }
  if (username.startsWith('system:'))
    return { kind: 'system', label: username }
  return { kind: 'user', label: username }
}

/** "2xx" … "5xx" for a code, or undefined. */
export function auditStatusClass(code: number | undefined): AuditStatusClass | undefined {
  if (code === undefined || code < 200 || code >= 600)
    return undefined
  return `${Math.floor(code / 100)}xx` as AuditStatusClass
}

/** `secrets`, or `pods/log` with a subresource. */
export function auditResourcePath(event: AuditEvent): string | undefined {
  const { resource, subresource } = event.objectRef ?? {}
  if (!resource)
    return undefined
  return subresource ? `${resource}/${subresource}` : resource
}

/** Milliseconds from request received to the stage's timestamp, when both parse. */
export function auditLatencyMs(event: AuditEvent): number | undefined {
  const start = Date.parse(event.requestReceivedTimestamp ?? '')
  const end = Date.parse(event.stageTimestamp ?? '')
  return Number.isNaN(start) || Number.isNaN(end) || end < start ? undefined : end - start
}

/** A short client name from a User-Agent: `kubectl/v1.31.0 (darwin/arm64) …` → `kubectl v1.31.0`. */
export function auditClientName(userAgent: string | undefined): string | undefined {
  const ua = userAgent?.trim()
  if (!ua)
    return undefined
  const product = /^([\w.-]+)\/(v?\d[\w.+-]*)/.exec(ua)
  if (product && !/^Mozilla$/i.test(product[1]!))
    return `${product[1]} ${product[2]}`
  return undefined
}

/** The object a request touched, with the core group as `''`. */
export function auditObjectRef(event: AuditEvent | undefined) {
  const ref = event?.objectRef
  return ref ? { ...ref, apiGroup: ref.apiGroup ?? '' } : undefined
}

/** "delete secrets/tls-cert": the verb and what it touched. */
export function auditLogTitle(event: AuditEvent): string {
  const path = auditResourcePath(event)
  const target = path ? [path, event.objectRef?.name].filter(Boolean).join('/') : event.requestURI
  return [event.verb, target].filter(Boolean).join(' ') || 'Audit event'
}

function fieldValue(event: AuditEvent, field: AuditLogFilterField): string | undefined {
  switch (field) {
    case 'verb':
      return event.verb
    case 'status':
      return auditStatusClass(event.responseStatus?.code)
    case 'resource':
      return event.objectRef?.resource
    case 'api_group':
      return event.objectRef ? (event.objectRef.apiGroup || CORE_API_GROUP) : undefined
    case 'namespace':
      return event.objectRef?.namespace
    case 'user':
      return event.user?.username
  }
}

// --- rows -----------------------------------------------------------------------

/** The audit event as a `LogEntry`: received time, `verb requestURI` as its line, the event as `data`. */
export function auditEventToLogEntry(event: AuditEvent): LogEntry<AuditEvent> {
  const { date, ns } = isoToNs(event.requestReceivedTimestamp || event.stageTimestamp)
  const labels: Record<string, string> = {}
  const put = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '')
      labels[key] = String(value)
  }
  put('verb', event.verb)
  put('status', event.responseStatus?.code)
  put('resource', auditResourcePath(event))
  put('api_group', fieldValue(event, 'api_group'))
  put('namespace', event.objectRef?.namespace)
  put('name', event.objectRef?.name)
  put('user', event.user?.username)
  put('source_ip', event.sourceIPs?.[0])
  put('stage', event.stage)
  return {
    id: event.auditID || `${ns}:${event.requestURI ?? ''}`,
    timestamp: date,
    timestampNs: ns,
    line: [event.verb, event.requestURI].filter(Boolean).join(' '),
    labels,
    data: event,
  }
}

/** The audit event behind an entry made by `auditEventToLogEntry`. */
export function auditEventFromEntry(entry: LogEntry): AuditEvent | undefined {
  const data = entry.data as AuditEvent | undefined
  return data && typeof data === 'object' && 'auditID' in data ? data : undefined
}

// --- CEL ------------------------------------------------------------------------

function selected(filters: LogFilters, field: AuditLogFilterField): string[] {
  const values = Object.hasOwn(filters, field) ? filters[field] : undefined
  return [...new Set((values ?? []).filter(v => v !== '' && v.length <= MAX_VALUE_LENGTH))]
}

function oneOf(path: string, values: string[]): string {
  return values.length === 1
    ? `${path} == ${celString(values[0]!)}`
    : `${path} in [${values.map(celString).join(', ')}]`
}

function statusCel(classes: string[]): string | undefined {
  const ranges = classes
    .filter((c): c is AuditStatusClass => (AUDIT_STATUS_CLASSES as readonly string[]).includes(c))
    .map((c) => {
      const low = Number(c[0]) * 100
      return `(responseStatus.code >= ${low} && responseStatus.code < ${low + 100})`
    })
  if (ranges.length === 0)
    return undefined
  return ranges.length === 1 ? ranges[0] : `(${ranges.join(' || ')})`
}

const CLOSERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' }

/**
 * Whether brackets balance outside string literals and every literal is
 * closed, reading literals as CEL does: single, double and triple quotes,
 * escapes, and raw (`r'…'`) strings where a backslash is just a backslash.
 * A `//` comment outside a string fails it too. A
 * filter that fails this could close the clauses it is ANDed into.
 */
export function isBalancedCel(expr: string): boolean {
  const stack: string[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr[i]!
    if (ch === '\'' || ch === '"') {
      let j = i - 1
      let raw = false
      while (j >= 0 && /[rb]/i.test(expr[j]!)) {
        if (/r/i.test(expr[j]!))
          raw = true
        j--
      }
      // Letters glued to an identifier aren't a prefix.
      if (j >= 0 && /\w/.test(expr[j]!))
        raw = false
      const delim = expr.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch
      i += delim.length
      for (;;) {
        if (i >= expr.length)
          return false
        if (!raw && expr[i] === '\\') {
          i += 2
          continue
        }
        if (expr.startsWith(delim, i)) {
          i += delim.length
          break
        }
        if (delim.length === 1 && (expr[i] === '\n' || expr[i] === '\r'))
          return false
        i++
      }
      continue
    }
    // A line comment could hide the closing bracket it is wrapped in.
    if (ch === '/' && expr[i + 1] === '/')
      return false
    if (CLOSERS[ch]) {
      stack.push(CLOSERS[ch])
    }
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (stack.pop() !== ch)
        return false
    }
    i++
  }
  return stack.length === 0
}

/** Why a free-form CEL filter can't be used, or undefined when it can. */
export function auditCelProblem(cel: string | undefined): string | undefined {
  const value = cel?.trim()
  if (!value)
    return undefined
  if (value.length > MAX_AUDIT_CEL_LENGTH)
    return `The filter is longer than ${MAX_AUDIT_CEL_LENGTH} characters.`
  if (!isBalancedCel(value))
    return 'The filter has an unclosed bracket or string, or a // comment.'
  return undefined
}

export interface AuditLogCelInput {
  /** The explorer's facet selections (`verb`, `status`, `resource`, `api_group`, `namespace`, `user`). */
  filters?: LogFilters
  /**
   * Matched as a substring of the resource name, namespace, resource type
   * and username, or as an exact audit ID. Case-sensitive (the server's
   * `contains`).
   */
  search?: string
  /** The host's fixed CEL, ANDed with everything (trusted, not checked). */
  extra?: string
  /** The reader's free-form CEL, ANDed in when `auditCelProblem` finds nothing wrong. */
  cel?: string
}

/**
 * The CEL filter for an `AuditLogQuery`: every field ANDed, values within a
 * field ORed (`in`), status classes as code ranges. Undefined when there is
 * nothing to filter. A free-form `cel` with a problem is left out; check it
 * with `auditCelProblem` first.
 */
export function buildAuditLogCel({ filters = {}, search, extra, cel }: AuditLogCelInput): string | undefined {
  const clauses: string[] = []
  const host = extra?.trim()
  if (host)
    clauses.push(`(${host})`)
  for (const field of AUDIT_LOG_FILTER_FIELDS) {
    const values = selected(filters, field)
    if (values.length === 0)
      continue
    if (field === 'status') {
      const status = statusCel(values)
      if (status)
        clauses.push(status)
      continue
    }
    const mapped = field === 'api_group' ? values.map(v => (v === CORE_API_GROUP ? '' : v)) : values
    clauses.push(oneOf(CEL_PATHS[field], mapped))
  }
  const query = search?.trim().slice(0, MAX_VALUE_LENGTH)
  if (query) {
    const q = celString(query)
    clauses.push(`(objectRef.name.contains(${q}) || objectRef.namespace.contains(${q}) || objectRef.resource.contains(${q}) || user.username.contains(${q}) || auditID == ${q})`)
  }
  const own = cel?.trim()
  if (own && !auditCelProblem(own))
    clauses.push(`(${own})`)
  return clauses.length ? clauses.join(' && ') : undefined
}

// --- facets -----------------------------------------------------------------------

/** Status codes counted into their classes, in class order. */
function statusOptions(values: readonly { value: string, count: number }[]) {
  const counts = new Map<string, number>()
  for (const { value, count } of values) {
    const cls = auditStatusClass(Number(value))
    if (cls)
      counts.set(cls, (counts.get(cls) ?? 0) + count)
  }
  return AUDIT_STATUS_CLASSES.filter(c => counts.has(c)).map(c => ({ value: c, count: counts.get(c)! }))
}

/** Sidebar facets from an `AuditLogFacetsQuery` result, in filter order. */
export function auditLogFacetsFromResult(result: SourceFacetsResult, fields: readonly AuditLogFilterField[] = AUDIT_LOG_FILTER_FIELDS): LogFacet[] {
  return fields.map((field) => {
    const values = result[AUDIT_LOG_FACET_PATHS[field]] ?? []
    const options = field === 'status'
      ? statusOptions(values)
      : field === 'api_group'
        ? values.map(v => ({ value: v.value || CORE_API_GROUP, count: v.count }))
        : values.filter(v => v.value)
    return { name: field, label: AUDIT_LOG_FILTER_LABELS[field], options }
  })
}

/** Sidebar facets counted from loaded rows, for a client without `facets`. */
export function auditLogFacetsFromEvents(events: readonly AuditEvent[], fields: readonly AuditLogFilterField[] = AUDIT_LOG_FILTER_FIELDS): LogFacet[] {
  return fields.map((field) => {
    const counts = new Map<string, number>()
    for (const event of events) {
      const value = fieldValue(event, field)
      if (value)
        counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    const entries = [...counts.entries()]
    const options = field === 'status'
      ? AUDIT_STATUS_CLASSES.filter(c => counts.has(c)).map(c => ({ value: c, count: counts.get(c)! }))
      : entries.sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }))
    return { name: field, label: AUDIT_LOG_FILTER_LABELS[field], options }
  })
}
