import type { Activity, ActivityActor, ActivityLink } from '../types'
import type { ActivityCurrentUser } from '../utils/current-user'
import { describe, expect, it } from 'vitest'
import {
  actorIdentity,
  CURRENT_USER_LABELS,
  currentUserSegments,
  isCurrentUserActor,
  isCurrentUserLink,
  mentionIdentity,
  opensWithCurrentUser,
  summaryPlainText,
} from '../utils/current-user'
import { splitLeadingActor, summaryDisplayText, summarySegments } from '../utils/summary'

const UID = '349000000000000001'

/** The actor as the server writes a person: the uid is the iam User's name, the name is the verified email. */
const alice: ActivityActor = {
  type: 'user',
  uid: UID,
  name: 'alice@example.com',
  email: 'alice@example.com',
  displayName: 'Alice Nguyen',
}

function userLink(marker: string, name: string, displayName?: string): ActivityLink {
  return {
    marker,
    resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name, uid: `k8s-${name}` },
    ...(displayName ? { displayName } : {}),
  }
}

const aliceLink = userLink('alice@example.com', UID, 'Alice Nguyen')

function activity(summary: string, links: ActivityLink[] = [], actor: ActivityActor = alice, changeSource: 'human' | 'system' = 'human'): Pick<Activity, 'spec'> {
  return { spec: { summary, changeSource, actor, resource: { kind: 'Secret', name: 'tls-cert' }, links } }
}

function texts(a: Pick<Activity, 'spec'>, currentUser: ActivityCurrentUser | undefined) {
  return currentUserSegments(summarySegments(a), currentUser).map(s => s.text)
}

describe('isCurrentUserActor', () => {
  const own = activity('alice@example.com updated Secret tls-cert')

  it('matches a person by uid', () => {
    expect(isCurrentUserActor(own, { uid: UID })).toBe(true)
    expect(isCurrentUserActor(own, { uid: '349000000000000002' })).toBe(false)
  })

  it('matches the actor name or email against the viewer\'s email or username, ignoring case', () => {
    expect(isCurrentUserActor(own, { email: 'Alice@Example.com' })).toBe(true)
    expect(isCurrentUserActor(own, { username: 'ALICE@EXAMPLE.COM' })).toBe(true)
    expect(isCurrentUserActor(activity('s', [], { type: 'user', name: 'alice', email: 'alice@example.com' }), { username: 'Alice' })).toBe(true)
    expect(isCurrentUserActor(own, { email: 'bob@example.com', username: 'bob' })).toBe(false)
    // A display name is not a username.
    expect(isCurrentUserActor(own, { username: 'Alice Nguyen' })).toBe(false)
  })

  it('never matches on empty or missing values', () => {
    expect(isCurrentUserActor(own, undefined)).toBe(false)
    expect(isCurrentUserActor(own, {})).toBe(false)
    expect(isCurrentUserActor(own, { uid: '', username: '', email: ' ' })).toBe(false)
    const blank = activity('s', [], { type: 'user', name: '', uid: '', email: '' })
    expect(isCurrentUserActor(blank, { uid: '', username: '', email: '' })).toBe(false)
    expect(isCurrentUserActor(blank, { uid: UID, email: 'alice@example.com' })).toBe(false)
    expect(isCurrentUserActor({ spec: undefined } as never, { uid: UID })).toBe(false)
  })

  it('only ever matches a person', () => {
    const viewer = { uid: UID, username: 'deployer@example.com', email: 'deployer@example.com' }
    expect(isCurrentUserActor(activity('s', [], { type: 'serviceaccount', uid: UID, name: 'deployer@example.com' }), viewer)).toBe(false)
    expect(isCurrentUserActor(activity('s', [], { type: 'controller', uid: UID, name: 'deployer@example.com' }), viewer)).toBe(false)
    expect(isCurrentUserActor(activity('s', [], { type: 'system', uid: UID, name: 'deployer@example.com' }), viewer)).toBe(false)
    // An untyped actor on a system change is automation.
    expect(isCurrentUserActor(activity('s', [], { type: '', uid: UID, name: 'deployer@example.com' }, 'system'), viewer)).toBe(false)
  })
})

describe('isCurrentUserLink', () => {
  it('matches an iam User link by resource name (not the Kubernetes uid) or by marker', () => {
    expect(isCurrentUserLink(aliceLink, { uid: UID })).toBe(true)
    expect(isCurrentUserLink(aliceLink, { uid: `k8s-${UID}` })).toBe(false)
    expect(isCurrentUserLink(aliceLink, { email: 'ALICE@example.com' })).toBe(true)
    expect(isCurrentUserLink(aliceLink, { username: 'alice@example.com' })).toBe(true)
    expect(isCurrentUserLink(aliceLink, { uid: 'other', email: 'bob@example.com' })).toBe(false)
  })

  it('ignores other kinds of link, and empty values', () => {
    const secret: ActivityLink = { marker: 'alice@example.com', resource: { kind: 'Secret', name: UID } }
    expect(isCurrentUserLink(secret, { uid: UID, email: 'alice@example.com' })).toBe(false)
    expect(isCurrentUserLink(aliceLink, undefined)).toBe(false)
    expect(isCurrentUserLink(aliceLink, {})).toBe(false)
    expect(isCurrentUserLink(userLink('', ''), { uid: '', username: '', email: '' })).toBe(false)
  })
})

describe('currentUserSegments', () => {
  const bobLink = userLink('bob@example.com', '349000000000000002', 'Bob Marsh')
  const invited = activity(
    'bob@example.com invited alice@example.com to project p',
    [bobLink, aliceLink],
    { type: 'user', uid: '349000000000000002', name: 'bob@example.com', displayName: 'Bob Marsh' },
  )

  it('reads "You" at the start of the sentence and "you" anywhere else', () => {
    const own = activity('alice@example.com updated Secret tls-cert', [aliceLink])
    expect(texts(own, { uid: UID }).join('')).toBe('You updated Secret tls-cert')
    expect(texts(invited, { uid: UID }).join('')).toBe('Bob Marsh invited you to project p')
    expect(texts(invited, { email: 'bob@example.com' }).join('')).toBe('You invited Alice Nguyen to project p')
  })

  it('keeps the verified email and the replaced name on the span', () => {
    const [first] = currentUserSegments(summarySegments(activity('alice@example.com updated Secret tls-cert', [aliceLink])), { uid: UID })
    expect(first).toMatchObject({ type: 'link', text: 'You', marker: 'alice@example.com', substituted: true, replaced: 'Alice Nguyen', link: aliceLink })
  })

  it('changes nothing without a viewer, or for someone else', () => {
    const segments = summarySegments(invited)
    expect(currentUserSegments(segments, undefined)).toBe(segments)
    expect(currentUserSegments(segments, { uid: 'nobody', email: 'carol@example.com' })).toEqual(segments)
  })

  it('never touches free text', () => {
    // The email is in the sentence twice; only the link span is the mention.
    const own = activity('alice@example.com updated Secret tls-cert (notified alice@example.com)', [aliceLink])
    expect(texts(own, { uid: UID }).join('')).toBe('You updated Secret tls-cert (notified alice@example.com)')
  })

  it.each([
    'alice@example.com is now a member of project p',
    'alice@example.com was invited to project p',
    'alice@example.com has joined project p',
    'alice@example.com doesn\'t have access to project p',
    'alice@example.com\'s invitation to project p expired',
    'alice@example.com’s invitation to project p expired',
  ])('keeps the name where "You" would not agree: %s', (summary) => {
    const a = activity(summary, [aliceLink])
    expect(texts(a, { uid: UID })[0]).toBe('Alice Nguyen')
    expect(summaryPlainText(a, { currentUser: { uid: UID } })).toBe(summaryDisplayText(a))
  })
})

describe('a summary that opens with the viewer\'s plain name', () => {
  // No User link: the sentence opens with the actor's name as text.
  const plain = activity('alice@example.com deleted Secret tls-cert')

  it('can open with "You"', () => {
    const lead = splitLeadingActor(plain)!
    expect(opensWithCurrentUser(plain, lead, { email: 'alice@example.com' })).toBe(true)
    expect(opensWithCurrentUser(plain, lead, { email: 'bob@example.com' })).toBe(false)
    expect(opensWithCurrentUser(plain, lead, undefined)).toBe(false)
    expect(summaryPlainText(plain, { currentUser: { uid: UID } })).toBe('You deleted Secret tls-cert')
  })

  it('keeps the name before a verb that needs the third person', () => {
    const passive = activity('alice@example.com was removed from project p')
    expect(opensWithCurrentUser(passive, splitLeadingActor(passive)!, { uid: UID })).toBe(false)
    expect(summaryPlainText(passive, { currentUser: { uid: UID } })).toBe('Alice Nguyen was removed from project p')
  })

  it('still finds the leading actor once their link reads "You"', () => {
    const own = activity('alice@example.com updated Secret tls-cert', [aliceLink])
    const lead = splitLeadingActor(own, currentUserSegments(summarySegments(own), { uid: UID }))
    expect(lead).toMatchObject({ name: 'You', linked: true })
    // A link whose marker is not the actor's name is matched by the name it showed.
    const nicknamed = activity('ally updated Secret tls-cert', [userLink('ally', UID, 'Alice Nguyen')])
    expect(splitLeadingActor(nicknamed, currentUserSegments(summarySegments(nicknamed), { uid: UID }))).toMatchObject({ name: 'You', linked: true })
  })
})

describe('summaryPlainText', () => {
  it('is the displayed summary without a viewer', () => {
    const own = activity('alice@example.com updated Secret tls-cert', [aliceLink])
    expect(summaryPlainText(own)).toBe(summaryDisplayText(own))
    expect(summaryPlainText(own, { currentUser: { uid: UID } })).toBe('You updated Secret tls-cert')
  })

  it('names automation "Datum" unless system details are on', () => {
    const controller = 'compute.datumapis.com/instance-controller'
    const auto = activity(`${controller} restarted Instance web-0`, [], { type: 'controller', name: controller }, 'system')
    expect(summaryPlainText(auto)).toBe('Datum restarted Instance web-0')
    expect(summaryPlainText(auto, { currentUser: { uid: UID } })).toBe('Datum restarted Instance web-0')
    expect(summaryPlainText(auto, { systemDetails: true })).toBe('instance-controller restarted Instance web-0')
  })
})

describe('identity for hover text', () => {
  it('keeps the display name and the verified email', () => {
    expect(actorIdentity(activity('s'))).toBe('Alice Nguyen · alice@example.com')
    expect(actorIdentity(activity('s', [], { type: 'user', name: 'alice@example.com' }))).toBe('alice@example.com')
  })

  it('says who a "You" mention stands for, and nothing for any other span', () => {
    expect(mentionIdentity({ replaced: 'Alice Nguyen', marker: 'alice@example.com' })).toBe('Alice Nguyen · alice@example.com')
    expect(mentionIdentity({ replaced: 'alice@example.com', marker: 'alice@example.com' })).toBe('alice@example.com')
    expect(mentionIdentity({ marker: 'alice@example.com' })).toBeUndefined()
  })

  it('names the viewer "You", "you" and "(you)"', () => {
    expect(CURRENT_USER_LABELS).toEqual({ subject: 'You', object: 'you', aside: '(you)' })
  })
})
