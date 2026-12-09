import { describe, expect, it } from 'vitest'
import { evaluateActivityCel } from '../fixtures/mock-cel'
import {
  actorInitials,
  cleanDisplayName,
  DISPLAY_NAME_MAX,
  shortActorName,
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

describe('actor helpers', () => {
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
