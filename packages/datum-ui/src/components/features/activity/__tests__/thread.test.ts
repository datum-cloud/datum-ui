import type { CollapsedActivityRow } from '../utils/collapse'
import { describe, expect, it } from 'vitest'
import { collapseRuns } from '../utils/collapse'
import { clockTime, exactTime } from '../utils/compact-time'
import { capitalizeSentence, splitLeadingActor } from '../utils/summary'
import { spansTenants, threadRows } from '../utils/thread'
import { makeActivity } from './helpers'

const at = (minute: number) => new Date(Date.UTC(2026, 0, 5, 12, minute)).toISOString()

function row(name: string, actor: string, iface?: string, tenant = 'acme-web'): CollapsedActivityRow {
  const head = makeActivity({ name, actor, timestamp: at(59 - Number(name.replace(/\D/g, '') || 0)), resourceName: name })
  if (iface)
    head.spec.interface = { type: iface }
  head.spec.tenant = { type: 'project', name: tenant }
  return { key: name, head, rest: [] }
}

describe('threadRows', () => {
  it('groups consecutive rows by the same actor through the same interface', () => {
    const rows = [row('a1', 'alice', 'cli'), row('a2', 'alice', 'cli'), row('b3', 'bob', 'cli'), row('a4', 'alice', 'cli')]
    expect(threadRows(rows).map(t => t.rows.map(r => r.key))).toEqual([['a1', 'a2'], ['b3'], ['a4']])
  })

  it('breaks on a different interface or tenant, and treats no interface like an unknown one', () => {
    const rows = [
      row('a1', 'alice', 'cli'),
      row('a2', 'alice', 'api'),
      row('a3', 'alice'),
      row('a4', 'alice', 'unknown'),
      row('a5', 'alice', 'unknown', 'acme-api'),
    ]
    expect(threadRows(rows).map(t => t.rows.map(r => r.key))).toEqual([['a1'], ['a2'], ['a3', 'a4'], ['a5']])
  })

  it('is keyed by its oldest row and headed by its newest', () => {
    const [thread] = threadRows([row('a1', 'alice', 'cli'), row('a2', 'alice', 'cli'), row('a3', 'alice', 'cli')])
    expect(thread!.key).toBe('a3')
    expect(thread!.head.metadata.name).toBe('a1')
    // A newer arrival joins the top; the key doesn't move.
    const [grown] = threadRows([row('a0', 'alice', 'cli'), row('a1', 'alice', 'cli'), row('a2', 'alice', 'cli'), row('a3', 'alice', 'cli')])
    expect(grown!.key).toBe('a3')
  })

  it('makes one "Datum" thread of consecutive automation, one per controller with system details', () => {
    const rows = ['networking.datumapis.com/gateway-controller', 'compute.datumapis.com/instance-controller'].map((controller, i) => {
      const r = row(`c${i + 1}`, controller)
      r.head.spec.actor.type = 'controller'
      r.head.spec.changeSource = 'system'
      return r
    })
    expect(threadRows(rows)).toHaveLength(1)
    expect(threadRows(rows, { systemDetails: true })).toHaveLength(2)
  })

  it('threads folded runs as single rows', () => {
    const activities = [1, 2, 3].map(i => makeActivity({ name: `s${i}`, actor: 'ctl', changeSource: 'system', timestamp: at(30 - i) }))
    const other = makeActivity({ name: 's4', actor: 'ctl', changeSource: 'system', timestamp: at(20), resourceName: 'other' })
    const threads = threadRows(collapseRuns([...activities, other], 'system'))
    expect(threads).toHaveLength(1)
    expect(threads[0]!.rows.map(r => [r.head.metadata.name, r.rest.length])).toEqual([['s1', 2], ['s4', 0]])
  })
})

describe('spansTenants', () => {
  it('is true only when rows belong to more than one tenant', () => {
    expect(spansTenants([])).toBe(false)
    expect(spansTenants([row('a1', 'alice').head, row('a2', 'bob').head])).toBe(false)
    expect(spansTenants([row('a1', 'alice').head, row('a2', 'bob', undefined, 'acme-api').head])).toBe(true)
    const none = makeActivity({ name: 'n' })
    expect(spansTenants([none, row('a1', 'alice').head])).toBe(false)
  })
})

describe('splitLeadingActor', () => {
  const linked = () => {
    const a = makeActivity({
      name: 'l',
      actor: 'alice@acme.dev',
      summary: 'alice@acme.dev deleted Secret tls',
      links: [
        { marker: 'alice@acme.dev', resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: 'u-alice' }, displayName: 'Alice Nguyen' },
        { marker: 'Secret tls', resource: { kind: 'Secret', name: 'tls' } },
      ],
    })
    a.spec.actor.displayName = 'Alice Nguyen'
    return a
  }

  it('finds the actor as the opening link span', () => {
    const lead = splitLeadingActor(linked())!
    expect(lead.name).toBe('Alice Nguyen')
    expect(lead.linked).toBe(true)
    expect(lead.rest.map(s => s.text)).toEqual([' deleted ', 'Secret tls'])
  })

  it('finds the actor as opening text: a raw name, an email or a display name', () => {
    /** The actor's name, then the rest of the sentence as written. */
    const split = (a: ReturnType<typeof makeActivity>, systemDetails = true) => {
      const lead = splitLeadingActor(a, undefined, { systemDetails })
      return lead && [lead.name, lead.linked, lead.rest.map(s => s.text).join('')]
    }
    const raw = makeActivity({ name: 'r', actor: 'gateway-controller', summary: 'gateway-controller updated HTTPProxy api' })
    expect(split(raw)).toEqual(['gateway-controller', false, ' updated HTTPProxy api'])

    // A controller is named without the API group it is registered under.
    const grouped = makeActivity({ name: 'g', actor: 'compute.datumapis.com/instance-controller', summary: 'compute.datumapis.com/instance-controller scaled Workload web' })
    grouped.spec.actor.type = 'controller'
    expect(split(grouped)).toEqual(['instance-controller', false, ' scaled Workload web'])
    // Without system details, it's Datum, still matched by its own name.
    expect(split(grouped, false)).toEqual(['Datum', false, ' scaled Workload web'])

    const sa = makeActivity({ name: 's', actor: 'deployer@acme.iam.datumapis.com', summary: 'deployer@acme.iam.datumapis.com patched Workload web' })
    sa.spec.actor.type = 'serviceaccount'
    expect(split(sa)).toEqual(['deployer', false, ' patched Workload web'])

    const named = makeActivity({ name: 'n', actor: 'alice@acme.dev', summary: 'Alice Nguyen renamed Domain acme.dev' })
    named.spec.actor.displayName = 'Alice Nguyen'
    expect(split(named)).toEqual(['Alice Nguyen', false, ' renamed Domain acme.dev'])

    const email = makeActivity({ name: 'e', actor: 'u-123', summary: 'bob@acme.dev created Secret x' })
    email.spec.actor.email = 'bob@acme.dev'
    expect(split(email)?.[2]).toBe(' created Secret x')
  })

  it('leaves alone a sentence that opens with something else', () => {
    expect(splitLeadingActor(makeActivity({ name: 'x', actor: 'alice@acme.dev', summary: 'Secret tls was rotated by alice@acme.dev' }))).toBeUndefined()
    // A longer word that merely starts with the name is not the name.
    expect(splitLeadingActor(makeActivity({ name: 'y', actor: 'web', summary: 'webhook delivered Event x' }))).toBeUndefined()
    // Another person's link at the start is not the actor.
    const other = linked()
    other.spec.actor = { type: 'user', name: 'bob@acme.dev' }
    expect(splitLeadingActor(other)).toBeUndefined()
    expect(splitLeadingActor(makeActivity({ name: 'z', summary: '' }), [])).toBeUndefined()
  })

  it('capitalises what is left', () => {
    expect(capitalizeSentence(' deleted Secret tls')).toBe('Deleted Secret tls')
    expect(capitalizeSentence('Updated x')).toBe('Updated x')
    expect(capitalizeSentence('')).toBe('')
  })
})

describe('row times', () => {
  it('gives the time of day, and the exact moment with its zone', () => {
    const date = new Date(2026, 0, 5, 14, 32, 7)
    expect(clockTime(date)).toBe('14:32')
    expect(clockTime(new Date(2026, 0, 5, 9, 5))).toBe('09:05')
    expect(exactTime(date)).toMatch(/^5 Jan 2026, 14:32:07 \S+/)
    expect(clockTime(undefined)).toBeUndefined()
    expect(clockTime('nope')).toBeUndefined()
    expect(exactTime('nope')).toBeUndefined()
  })
})
