import { describe, expect, it } from 'vitest'
import { evaluateActivityCel } from '../fixtures/mock-cel'
import {
  actorInitials,
  cleanDisplayName,
  DISPLAY_NAME_MAX,
  shortActorName,
  splitLeadingActor,
  summaryDisplayText,
  summarySegments,
} from '../utils/summary'
import { detectVerb, summaryHasVerb, verbCel } from '../utils/verb'
import { makeActivity } from './helpers'

describe('summarySegments', () => {
  it('links markers, longest first, without overlaps', () => {
    const a = makeActivity({
      name: 'a',
      summary: 'alice updated HTTPProxy api-gateway in api-gateway-ns',
      links: [
        { marker: 'api-gateway', resource: { kind: 'Namespace', name: 'x' } },
        {
          marker: 'HTTPProxy api-gateway',
          resource: { kind: 'HTTPProxy', name: 'api-gateway', uid: 'h1' },
        },
      ],
    })
    const segs = summarySegments(a)
    expect(segs.map(s => [s.type, s.text])).toEqual([
      ['text', 'alice updated '],
      ['link', 'HTTPProxy api-gateway'],
      ['text', ' in '],
      ['link', 'api-gateway'],
      ['text', '-ns'],
    ])
  })

  it('is plain text without links', () => {
    expect(summarySegments(makeActivity({ name: 'a', summary: 'hello' }))).toEqual([
      { type: 'text', text: 'hello' },
    ])
  })
})

describe('whole-name matching', () => {
  /** Segments as [emphasised?, text] pairs. */
  const marks = (a: ReturnType<typeof makeActivity>) => summarySegments(a).map(s => [s.type === 'link', s.text])
  /** Only the emphasised texts, in order. */
  const emphasised = (a: ReturnType<typeof makeActivity>) => summarySegments(a).filter(s => s.type === 'link').map(s => s.text)
  const workload = (name: string) => ({ marker: name, resource: { kind: 'Workload', name, uid: `wl-${name}` } })

  it('emphasises an instance and its workload whole, not the workload name inside the instance name', () => {
    const a = makeActivity({
      name: 'a',
      kind: 'Instance',
      resourceName: 'edge-gw-4f2a91c7-gateway-us-east-1-0',
      summary: 'Instance edge-gw-4f2a91c7-gateway-us-east-1-0 of workload edge-gw-4f2a91c7 in us-east-1 started running',
      // The server's only link is to the workload.
      links: [workload('edge-gw-4f2a91c7')],
    })
    expect(marks(a)).toEqual([
      [false, 'Instance '],
      [true, 'edge-gw-4f2a91c7-gateway-us-east-1-0'],
      [false, ' of workload '],
      [true, 'edge-gw-4f2a91c7'],
      [false, ' in us-east-1 started running'],
    ])
    // The instance's span links to the activity's own resource.
    const [instance, linked] = summarySegments(a).filter(s => s.type === 'link')
    expect(instance!.link.resource).toBe(a.spec.resource)
    expect(linked!.link.resource.kind).toBe('Workload')
  })

  it('skips a marker that is only the start, the end or the middle of a longer name', () => {
    const prefix = makeActivity({ name: 'p', resourceName: 'other', summary: 'scaled web-eu-1 for workload web', links: [workload('web')] })
    expect(marks(prefix)).toEqual([[false, 'scaled web-eu-1 for workload '], [true, 'web']])

    const suffix = makeActivity({ name: 's', resourceName: 'other', summary: 'replaced old-web and my_web with web', links: [workload('web')] })
    expect(marks(suffix)).toEqual([[false, 'replaced old-web and my_web with '], [true, 'web']])

    const middle = makeActivity({ name: 'm', resourceName: 'other', summary: 'moved eu-web-1 next to web', links: [workload('web')] })
    expect(marks(middle)).toEqual([[false, 'moved eu-web-1 next to '], [true, 'web']])

    // Digits and letters continue a name as well.
    const digits = makeActivity({ name: 'd', resourceName: 'other', summary: 'web2 and webhook are not web', links: [workload('web')] })
    expect(marks(digits)).toEqual([[false, 'web2 and webhook are not '], [true, 'web']])
  })

  it('does not find a domain inside its subdomain', () => {
    const domain = { marker: 'acme.dev', resource: { kind: 'Domain', name: 'acme.dev', uid: 'd1' } }
    const a = makeActivity({ name: 'a', resourceName: 'other', summary: 'pointed www.acme.dev and acme.dev.internal at acme.dev', links: [domain] })
    expect(marks(a)).toEqual([[false, 'pointed www.acme.dev and acme.dev.internal at '], [true, 'acme.dev']])
  })

  it('matches at the start and end of the summary and before punctuation', () => {
    const domain = { marker: 'acme.dev', resource: { kind: 'Domain', name: 'acme.dev', uid: 'd1' } }
    const at = (summary: string) => marks(makeActivity({ name: 'a', resourceName: 'other', summary, links: [domain] }))
    expect(at('acme.dev was verified')).toEqual([[true, 'acme.dev'], [false, ' was verified']])
    expect(at('verified acme.dev')).toEqual([[false, 'verified '], [true, 'acme.dev']])
    // A full stop that ends the sentence is not part of the name.
    expect(at('verified www.acme.dev, then acme.dev.')).toEqual([[false, 'verified www.acme.dev, then '], [true, 'acme.dev'], [false, '.']])
    expect(at('verified acme.dev, then waited')).toEqual([[false, 'verified '], [true, 'acme.dev'], [false, ', then waited']])
    expect(at('verified (acme.dev): ok')).toEqual([[false, 'verified ('], [true, 'acme.dev'], [false, '): ok']])
    expect(at('verified "acme.dev"/acme.dev')).toEqual([[false, 'verified "'], [true, 'acme.dev'], [false, '"/acme.dev']])
  })

  it('places the longer of two markers first when one contains the other, and never overlaps them', () => {
    const a = makeActivity({
      name: 'a',
      resourceName: 'other',
      summary: 'moved web-eu-1 from web to web-eu',
      links: [workload('web'), workload('web-eu'), workload('web-eu-1')],
    })
    expect(marks(a)).toEqual([
      [false, 'moved '],
      [true, 'web-eu-1'],
      [false, ' from '],
      [true, 'web'],
      [false, ' to '],
      [true, 'web-eu'],
    ])
  })

  it('takes the first whole occurrence of a repeated marker', () => {
    const a = makeActivity({ name: 'a', resourceName: 'other', summary: 'web-1 replaced web, and web is ready', links: [workload('web')] })
    expect(marks(a)).toEqual([[false, 'web-1 replaced '], [true, 'web'], [false, ', and web is ready']])
  })

  it('falls back to the first occurrence when a marker never stands alone', () => {
    const a = makeActivity({ name: 'a', resourceName: 'other', summary: 'restarted web-eu-1 and web-us-1', links: [workload('web')] })
    expect(marks(a)).toEqual([[false, 'restarted '], [true, 'web'], [false, '-eu-1 and web-us-1']])
  })

  it('emphasises the activity\'s own resource when no link covers it, and only as a whole name', () => {
    const own = makeActivity({ name: 'o', kind: 'Secret', resourceName: 'tls-cert', summary: 'rotated Secret tls-cert, kept tls-cert-old' })
    expect(marks(own)).toEqual([[false, 'rotated Secret '], [true, 'tls-cert'], [false, ', kept tls-cert-old']])

    // Never a fallback: a name that only appears inside another is left alone.
    const inside = makeActivity({ name: 'i', kind: 'Secret', resourceName: 'tls', summary: 'rotated tls-cert' })
    expect(emphasised(inside)).toEqual([])

    // A link to the same resource already covers it; its other mentions stay plain.
    const linked = makeActivity({
      name: 'l',
      kind: 'HTTPProxy',
      resourceName: 'api',
      summary: 'alice updated HTTPProxy api; api is ready',
      links: [{ marker: 'HTTPProxy api', resource: { kind: 'HTTPProxy', name: 'api' } }],
    })
    expect(emphasised(linked)).toEqual(['HTTPProxy api'])

    // A link to something else that happens to span the name: nothing is doubled.
    const spanned = makeActivity({
      name: 's',
      kind: 'Instance',
      resourceName: 'web-0',
      summary: 'workload web/web-0 restarted',
      links: [{ marker: 'web/web-0', resource: { kind: 'Workload', name: 'web' } }],
    })
    expect(emphasised(spanned)).toEqual(['web/web-0'])
  })

  it('still finds the leading actor, so a thread row can drop it', () => {
    const a = makeActivity({
      name: 'a',
      actor: 'compute.datumapis.com/instance-controller',
      kind: 'Instance',
      resourceName: 'web-us-east-1-0',
      summary: 'compute.datumapis.com/instance-controller started Instance web-us-east-1-0 of workload web',
      links: [workload('web')],
    })
    a.spec.actor.type = 'controller'
    expect(splitLeadingActor(a)!.name).toBe('Datum')
    const lead = splitLeadingActor(a, undefined, { systemDetails: true })!
    expect(lead.name).toBe('instance-controller')
    expect(lead.rest.map(s => [s.type === 'link', s.text])).toEqual([
      [false, ' started Instance '],
      [true, 'web-us-east-1-0'],
      [false, ' of workload '],
      [true, 'web'],
    ])
  })
})

describe('actor helpers', () => {
  it('shortens controller names to their last path segment', () => {
    expect(shortActorName('compute.datumapis.com/instance-controller')).toBe('instance-controller')
    expect(shortActorName('billing-controller')).toBe('billing-controller')
    expect(shortActorName('alice@acme.dev')).toBe('alice@acme.dev')
    expect(shortActorName('group/')).toBe('group')
  })

  it('shortens service accounts and builds initials', () => {
    expect(shortActorName('system:serviceaccount:ci:deployer')).toBe('deployer')
    expect(actorInitials('Alice Nguyen')).toBe('AN')
    expect(actorInitials('ben@acme.dev')).toBe('BE')
    expect(actorInitials('gateway-controller')).toBe('GC')
  })
})

describe('verbs', () => {
  it('finds the first verb word', () => {
    expect(detectVerb('Alice Nguyen created Domain acme.dev')).toEqual({
      verb: 'create',
      word: 'created',
    })
    expect(detectVerb('ben removed UserInvitation x')).toEqual({ verb: 'delete', word: 'removed' })
    expect(detectVerb('controller reconciled Thing')).toEqual({ verb: 'other' })
  })

  it('matches like the CEL contains() filter', () => {
    expect(summaryHasVerb('a patched X y', 'update')).toBe(true)
    expect(summaryHasVerb('a created X y', 'update')).toBe(false)
  })
})

describe('verb filter parity (badge, client matcher, server CEL)', () => {
  // CEL evaluated with the preview's evaluator for the subset we generate.
  const serverMatches = (summary: string, verb: 'create' | 'update' | 'delete') =>
    evaluateActivityCel(`(${verbCel(verb).join(' || ')})`, { spec: { summary } })

  const cases: [string, 'create' | 'update' | 'delete'][] = [
    ['Created HTTPProxy x', 'create'],
    ['Pod web deleted', 'delete'],
    ['alice deleted: HTTPProxy api-gateway', 'delete'],
    ['alice updated HTTPProxy x, then left', 'update'],
    ['Removed. HTTPProxy x', 'delete'],
  ]

  it.each(cases)('%s → %s', (summary, verb) => {
    expect(detectVerb(summary).verb).toBe(verb)
    expect(summaryHasVerb(summary, verb)).toBe(true)
    expect(serverMatches(summary, verb)).toBe(summary !== 'Removed. HTTPProxy x')
  })

  it('does not match substrings of other words', () => {
    expect(summaryHasVerb('alice recreated thing', 'create')).toBe(false)
    expect(serverMatches('alice recreated thing', 'create')).toBe(false)
    expect(detectVerb('undeleted things').verb).toBe('other')
  })
})

describe('display-name substitution on link spans', () => {
  const user = (name: string, displayName?: string) => ({
    marker: name,
    resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: `u-${name}` },
    ...(displayName ? { displayName } : {}),
  })
  const base = (summary: string, links: unknown[], actor: Record<string, string>) =>
    ({
      spec: {
        summary,
        changeSource: 'human',
        actor: { type: 'user', ...actor },
        resource: { kind: 'K', name: 'n' },
        links,
      },
    }) as never

  it('shows a User link display name and keeps the marker (email) for the tooltip', () => {
    const segs = summarySegments(
      base('alice@acme.dev deleted Secret x', [user('alice@acme.dev', 'Alice Nguyen')], {
        name: 'alice@acme.dev',
      }),
    )
    expect(segs[0]).toMatchObject({
      type: 'link',
      text: 'Alice Nguyen',
      marker: 'alice@acme.dev',
      substituted: true,
    })
  })

  it('falls back to the actor display name when the span is exactly actor.name', () => {
    const segs = summarySegments(
      base(
        'ben@acme.dev deleted Secret x',
        [{ marker: 'ben@acme.dev', resource: { kind: 'User', name: 'b' } }],
        {
          name: 'ben@acme.dev',
          displayName: 'Ben Ortiz',
        },
      ),
    )
    expect(segs[0]).toMatchObject({ text: 'Ben Ortiz', marker: 'ben@acme.dev', substituted: true })
  })

  it('keeps duplicate display names attached to the right emails', () => {
    const segs = summarySegments(
      base(
        'jordan.lee@acme.dev invited jordan.lee@contractor.io to project p',
        [user('jordan.lee@acme.dev', 'Jordan Lee'), user('jordan.lee@contractor.io', 'Jordan Lee')],
        { name: 'jordan.lee@acme.dev', displayName: 'Jordan Lee' },
      ),
    ).filter(s => s.type === 'link')
    expect(segs.map(s => [s.text, s.type === 'link' && s.marker])).toEqual([
      ['Jordan Lee', 'jordan.lee@acme.dev'],
      ['Jordan Lee', 'jordan.lee@contractor.io'],
    ])
  })

  it('never replaces emails in free text', () => {
    // The actor's email appears twice but only one span is a link.
    const segs = summarySegments(
      base(
        'alice@acme.dev updated Secret x (notified alice@acme.dev)',
        [{ marker: 'Secret x', resource: { kind: 'Secret', name: 'x' } }],
        { name: 'alice@acme.dev', displayName: 'Alice Nguyen' },
      ),
    )
    expect(segs.map(s => s.text).join('')).toBe(
      'alice@acme.dev updated Secret x (notified alice@acme.dev)',
    )
  })

  it('does not substitute display names on non-User links', () => {
    const segs = summarySegments(
      base(
        'a@x.io created Domain d',
        [{ marker: 'Domain d', resource: { kind: 'Domain', name: 'd' }, displayName: 'Pretty' }],
        {
          name: 'a@x.io',
        },
      ),
    )
    expect(segs.find(s => s.type === 'link')).toMatchObject({
      text: 'Domain d',
      substituted: false,
    })
  })

  it('shows substituted names in the plain-text summary', () => {
    expect(
      summaryDisplayText(
        base('alice@acme.dev deleted Secret x', [user('alice@acme.dev', 'Alice Nguyen')], {
          name: 'alice@acme.dev',
        }),
      ),
    ).toBe('Alice Nguyen deleted Secret x')
  })

  it('cleans and caps self-asserted names', () => {
    expect(cleanDisplayName('  Alice\u202E  Nguyen \n')).toBe('Alice Nguyen')
    expect(cleanDisplayName('Zero\u200Bwidth')).toBe('Zerowidth')
    expect(cleanDisplayName('   ')).toBeUndefined()
    const long = cleanDisplayName('x'.repeat(200))!
    expect(long.length).toBe(DISPLAY_NAME_MAX)
    expect(long.endsWith('…')).toBe(true)
  })
})
