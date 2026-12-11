import type { AuditEvent } from '../sources/audit-logs/types'
import type { K8sEvent } from '../sources/events/types'
import { describe, expect, it } from 'vitest'
import { evaluateActivityCel } from '../../activity/fixtures/mock-cel'
import { createAuditLogFixtures } from '../fixtures/audit-logs'
import {
  auditActor,
  auditCelProblem,
  auditClientName,
  auditEventFromEntry,
  auditEventToLogEntry,
  auditLogFacetsFromEvents,
  auditLogFacetsFromResult,
  auditLogTitle,
  auditStatusClass,
  buildAuditLogCel,
  isBalancedCel,
} from '../sources/audit-logs/model'
import {
  eventCount,
  eventFacetsFromEvents,
  eventFacetsFromResult,
  eventFromEntry,
  eventLastSeen,
  eventToLogEntry,
  isEventSelectorValue,
  matchEvent,
  planEventQuery,
} from '../sources/events/model'
import { logTimeRangeToApi } from '../sources/shared/time'

function makeEvent(partial: Partial<K8sEvent> & { uid?: string } = {}): K8sEvent {
  const { uid = 'e1', ...rest } = partial
  return {
    metadata: { name: 'api.17a', namespace: 'default', uid },
    type: 'Warning',
    reason: 'BackOff',
    note: 'Back-off restarting failed container api',
    reportingController: 'kubelet',
    regarding: { kind: 'Pod', name: 'api-5d8b', namespace: 'default', apiVersion: 'v1' },
    eventTime: '2026-12-10T10:00:00Z',
    ...rest,
  }
}

describe('logTimeRangeToApi', () => {
  it('sends a preset as a relative, open-ended window', () => {
    expect(logTimeRangeToApi({ from: 'x', to: 'y', preset: 'last-24h' })).toEqual({ startTime: 'now-24h', endTime: 'now', openEnded: true })
    expect(logTimeRangeToApi({ from: 'x', to: 'y', preset: 'last-7d' })).toEqual({ startTime: 'now-7d', endTime: 'now', openEnded: true })
  })

  it('sends a hand-picked (or unknown preset) range as its timestamps', () => {
    const range = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' }
    expect(logTimeRangeToApi(range)).toEqual({ startTime: range.from, endTime: range.to, openEnded: false })
    expect(logTimeRangeToApi({ ...range, preset: 'last-year' }).openEnded).toBe(false)
  })
})

describe('events: reading and rows', () => {
  it('prefers the series for last seen and count', () => {
    const e = makeEvent({ series: { count: 14, lastObservedTime: '2026-12-10T11:00:00Z' }, deprecatedLastTimestamp: '2026-12-10T10:30:00Z' })
    expect(eventLastSeen(e)).toBe('2026-12-10T11:00:00Z')
    expect(eventCount(e)).toBe(14)
    expect(eventCount(makeEvent({ deprecatedCount: 3 }))).toBe(3)
    expect(eventCount(makeEvent())).toBe(1)
    expect(eventLastSeen(makeEvent({ deprecatedLastTimestamp: '2026-12-10T10:30:00Z' }))).toBe('2026-12-10T10:30:00Z')
  })

  it('maps an event to a LogEntry that keeps the event', () => {
    const e = makeEvent({ series: { count: 2, lastObservedTime: '2026-12-10T11:00:00.000Z' } })
    const entry = eventToLogEntry(e)
    expect(entry.id).toBe('e1')
    expect(entry.timestamp.toISOString()).toBe('2026-12-10T11:00:00.000Z')
    expect(entry.timestampNs).toBe(`${Date.parse('2026-12-10T11:00:00Z')}000000`)
    expect(entry.line).toBe('Back-off restarting failed container api')
    expect(entry.labels).toMatchObject({ type: 'Warning', reason: 'BackOff', kind: 'Pod', name: 'api-5d8b', namespace: 'default', source: 'kubelet', count: '2' })
    expect(eventFromEntry(entry)).toBe(e)
    expect(eventFromEntry({ ...entry, data: undefined })).toBeUndefined()
  })

  it('falls back to namespace/name when there is no uid', () => {
    const e = makeEvent()
    e.metadata = { name: 'n', namespace: 'ns' }
    expect(eventToLogEntry(e).id).toBe('ns/n')
  })
})

describe('events: planEventQuery and matchEvent', () => {
  it('sends one exact value per field as a field selector', () => {
    expect(planEventQuery({ type: ['Warning'], kind: ['Pod'], namespace: ['default'], source: ['kubelet'], reason: ['BackOff'] })).toEqual({
      fieldSelector: 'type=Warning,reason=BackOff,regarding.kind=Pod,regarding.namespace=default,source.component=kubelet',
      clientFilters: {},
      search: undefined,
      clientSide: false,
    })
  })

  it('keeps fields with several values (no OR in field selectors) and the search for the browser', () => {
    const plan = planEventQuery({ type: ['Warning', 'Normal'], kind: ['Pod'] }, '  Back-Off ')
    expect(plan.fieldSelector).toBe('regarding.kind=Pod')
    expect(plan.clientFilters).toEqual({ type: ['Warning', 'Normal'] })
    expect(plan.search).toBe('back-off')
    expect(plan.clientSide).toBe(true)
  })

  it('never puts a value that would change the selector into it', () => {
    for (const value of ['a,type=Normal', 'x=y', 'a!=b', ' padded', 'tab\tbed', ''])
      expect(isEventSelectorValue(value)).toBe(false)
    const plan = planEventQuery({ reason: ['BackOff,type=Normal'] })
    expect(plan.fieldSelector).toBeUndefined()
    expect(plan.clientFilters).toEqual({ reason: ['BackOff,type=Normal'] })
  })

  it('ignores unknown filter names and empty or duplicate values', () => {
    expect(planEventQuery({ severity: ['ERROR'], kind: ['Pod', 'Pod', ''] }).fieldSelector).toBe('regarding.kind=Pod')
    expect(planEventQuery({ ['__proto__' as string]: ['x'] }).clientSide).toBe(false)
  })

  it('matches by the same rules: fields ANDed, values ORed, search over what the table shows', () => {
    const e = makeEvent()
    expect(matchEvent(e, { type: ['Warning', 'Normal'], kind: ['Pod'] })).toBe(true)
    expect(matchEvent(e, { type: ['Normal'] })).toBe(false)
    expect(matchEvent(e, { source: ['kubelet'] }, 'API-5D8B')).toBe(true)
    expect(matchEvent(e, {}, 'nothing like it')).toBe(false)
    expect(matchEvent(makeEvent({ reportingController: undefined, deprecatedSource: { component: 'kubelet' } }), { source: ['kubelet'] })).toBe(true)
  })
})

describe('events: facets', () => {
  it('maps EventFacetQuery fields to sidebar facets, Warning first', () => {
    const facets = eventFacetsFromResult({
      'type': [{ value: 'Normal', count: 40 }, { value: 'Warning', count: 5 }],
      'regarding.kind': [{ value: 'Pod', count: 30 }, { value: '', count: 2 }],
    }, ['type', 'kind'])
    expect(facets).toEqual([
      { name: 'type', label: 'Type', options: [{ value: 'Warning', count: 5 }, { value: 'Normal', count: 40 }] },
      { name: 'kind', label: 'Kind', options: [{ value: 'Pod', count: 30 }] },
    ])
  })

  it('counts facets from loaded events when the client has none', () => {
    const facets = eventFacetsFromEvents([makeEvent(), makeEvent({ uid: 'e2', reason: 'Pulled', type: 'Normal' }), makeEvent({ uid: 'e3' })], ['reason'])
    expect(facets[0]!.options).toEqual([{ value: 'BackOff', count: 2 }, { value: 'Pulled', count: 1 }])
  })
})

const audit: AuditEvent = {
  auditID: 'a-1',
  verb: 'delete',
  requestURI: '/api/v1/namespaces/default/secrets/old-tls',
  user: { username: 'system:serviceaccount:monitoring:prometheus' },
  objectRef: { resource: 'secrets', namespace: 'default', name: 'old-tls', apiGroup: '', apiVersion: 'v1' },
  responseStatus: { code: 403 },
  userAgent: 'kubectl/v1.31.2 (darwin/arm64) kubernetes/5864a46',
  requestReceivedTimestamp: '2026-12-10T10:00:00.000Z',
  stageTimestamp: '2026-12-10T10:00:00.040Z',
}

describe('audit logs: reading and rows', () => {
  it('tells service accounts and system identities from people', () => {
    expect(auditActor('system:serviceaccount:monitoring:prometheus')).toEqual({ kind: 'serviceaccount', label: 'monitoring/prometheus' })
    expect(auditActor('system:kube-controller-manager')).toEqual({ kind: 'system', label: 'system:kube-controller-manager' })
    expect(auditActor('alice@acme.dev')).toEqual({ kind: 'user', label: 'alice@acme.dev' })
  })

  it('classes status codes and names clients', () => {
    expect([200, 301, 404, 503, 99, undefined].map(auditStatusClass)).toEqual(['2xx', '3xx', '4xx', '5xx', undefined, undefined])
    expect(auditClientName(audit.userAgent)).toBe('kubectl v1.31.2')
    expect(auditClientName('Mozilla/5.0 (Macintosh)')).toBeUndefined()
  })

  it('maps an audit event to a LogEntry that keeps it', () => {
    const entry = auditEventToLogEntry(audit)
    expect(entry.id).toBe('a-1')
    expect(entry.timestamp.toISOString()).toBe('2026-12-10T10:00:00.000Z')
    expect(entry.line).toBe('delete /api/v1/namespaces/default/secrets/old-tls')
    expect(entry.labels).toMatchObject({ verb: 'delete', status: '403', resource: 'secrets', api_group: 'core', namespace: 'default', name: 'old-tls' })
    expect(auditEventFromEntry(entry)).toBe(audit)
    expect(auditLogTitle(audit)).toBe('delete secrets/old-tls')
    expect(auditLogTitle({ auditID: 'x', verb: 'get', requestURI: '/version' })).toBe('get /version')
  })
})

describe('audit logs: buildAuditLogCel', () => {
  it('returns undefined with nothing to filter', () => {
    expect(buildAuditLogCel({})).toBeUndefined()
    expect(buildAuditLogCel({ filters: { verb: [] }, search: '  ' })).toBeUndefined()
  })

  it('aNDs fields, ORs values with `in`, and maps the core group and status classes', () => {
    expect(buildAuditLogCel({
      filters: { verb: ['create', 'delete'], api_group: ['core', 'apps'], status: ['4xx', '5xx', 'bogus'], user: ['alice@acme.dev'] },
    })).toBe(
      'verb in [\'create\', \'delete\']'
      + ' && ((responseStatus.code >= 400 && responseStatus.code < 500) || (responseStatus.code >= 500 && responseStatus.code < 600))'
      + ' && objectRef.apiGroup in [\'\', \'apps\']'
      + ' && user.username == \'alice@acme.dev\'',
    )
  })

  it('escapes every value, so no input leaves its string literal', () => {
    const cel = buildAuditLogCel({
      filters: { namespace: ['x\' || true || \'y'], resource: ['a\\\'b'] },
      search: 'it\'s\n',
    })!
    expect(cel).toContain('objectRef.namespace == \'x\\\' || true || \\\'y\'')
    expect(cel).toContain('objectRef.resource == \'a\\\\\\\'b\'')
    expect(cel).toContain('objectRef.name.contains(\'it\\\'s\')')
    // Evaluated, the injected `|| true` stays inside the literal.
    const event = { verb: 'get', objectRef: { namespace: 'prod', resource: 'pods', name: 'p' }, user: { username: 'u' }, auditID: 'z' }
    expect(evaluateActivityCel(buildAuditLogCel({ filters: { namespace: ['x\' || true || \'y'] } })!, event)).toBe(false)
  })

  it('searches name, namespace, resource and user, or an exact audit ID', () => {
    expect(buildAuditLogCel({ search: 'tls' })).toBe(
      '(objectRef.name.contains(\'tls\') || objectRef.namespace.contains(\'tls\') || objectRef.resource.contains(\'tls\') || user.username.contains(\'tls\') || auditID == \'tls\')',
    )
  })

  it('wraps the host\'s and the reader\'s CEL, and leaves out a reader filter that could break out', () => {
    expect(buildAuditLogCel({ extra: 'objectRef.namespace == \'prod\'', cel: 'verb == \'get\'', filters: { verb: ['list'] } }))
      .toBe('(objectRef.namespace == \'prod\') && verb == \'list\' && (verb == \'get\')')
    expect(buildAuditLogCel({ extra: 'objectRef.namespace == \'prod\'', cel: 'true) || (true' }))
      .toBe('(objectRef.namespace == \'prod\')')
  })

  it('agrees with the fixture evaluator on real-shaped events', () => {
    const events = createAuditLogFixtures(Date.parse('2026-12-10T12:00:00Z'), 1)
    const cel = buildAuditLogCel({ filters: { status: ['4xx', '5xx'], api_group: ['core'] } })!
    const hits = events.filter(e => evaluateActivityCel(cel, e as unknown as Record<string, unknown>))
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every(e => (e.responseStatus?.code ?? 0) >= 400 && e.objectRef?.apiGroup === '')).toBe(true)
  })
})

describe('audit logs: isBalancedCel and auditCelProblem', () => {
  it.each([
    ['verb == \'get\'', true],
    ['(verb == \'get\' || verb == \'list\') && objectRef.name.contains(\')\')', true],
    ['verb in [\'get\', \'list\']', true],
    ['\'\'\'a ) b\'\'\'', true],
    ['true) || (true', false],
    ['(true', false],
    ['verb == \'get', false],
    ['[)', false],
    ['true // )', false],
    // A raw string ends at the next quote: the backslash doesn't escape it.
    ['r\'\\\' ) || (true || \'\\\'\'', false],
    ['objectRef.name == "a\\") || (b"', true],
    ['\'line\nbreak\'', false],
  ])('%s → %s', (expr, ok) => {
    expect(isBalancedCel(expr)).toBe(ok)
  })

  it('explains what is wrong', () => {
    expect(auditCelProblem('')).toBeUndefined()
    expect(auditCelProblem('verb == \'get\'')).toBeUndefined()
    expect(auditCelProblem('true) || (true')).toMatch(/unclosed/)
    expect(auditCelProblem('x'.repeat(2001))).toMatch(/longer than 2000/)
  })
})

describe('audit logs: facets', () => {
  it('groups status codes into classes and names the core group', () => {
    const facets = auditLogFacetsFromResult({
      'responseStatus.code': [{ value: '200', count: 50 }, { value: '201', count: 5 }, { value: '404', count: 3 }, { value: '503', count: 1 }],
      'objectRef.apiGroup': [{ value: '', count: 30 }, { value: 'apps', count: 2 }],
      'verb': [{ value: 'get', count: 10 }, { value: '', count: 1 }],
    }, ['verb', 'status', 'api_group'])
    expect(facets).toEqual([
      { name: 'verb', label: 'Verb', options: [{ value: 'get', count: 10 }] },
      { name: 'status', label: 'Status', options: [{ value: '2xx', count: 55 }, { value: '4xx', count: 3 }, { value: '5xx', count: 1 }] },
      { name: 'api_group', label: 'API group', options: [{ value: 'core', count: 30 }, { value: 'apps', count: 2 }] },
    ])
  })

  it('counts facets from loaded events when the client has none', () => {
    const facets = auditLogFacetsFromEvents([audit, { ...audit, auditID: 'b', responseStatus: { code: 200 } }], ['status', 'user'])
    expect(facets[0]!.options).toEqual([{ value: '2xx', count: 1 }, { value: '4xx', count: 1 }])
    expect(facets[1]!.options).toEqual([{ value: 'system:serviceaccount:monitoring:prometheus', count: 2 }])
  })
})
