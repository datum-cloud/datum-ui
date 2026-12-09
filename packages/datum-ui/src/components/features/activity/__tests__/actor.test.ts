import type { Activity, ActivityActor } from '../types'
import { afterEach, describe, expect, it } from 'vitest'
import { isAvatarBroken, markAvatarBroken, resetBrokenAvatars } from '../utils/avatar'
import { actorDisplayNames, actorInitials, actorLabel, actorSecondary } from '../utils/summary'

function withActor(actor: ActivityActor): Pick<Activity, 'spec'> {
  return {
    spec: {
      summary: 's',
      changeSource: 'human',
      actor,
      resource: { kind: 'K', name: 'n' },
    },
  }
}

describe('actor name resolution', () => {
  it('prefers the display name and keeps the email as secondary', () => {
    const a = withActor({
      type: 'user',
      name: 'alice@acme.dev',
      email: 'alice@acme.dev',
      displayName: 'Alice Nguyen',
    })
    expect(actorLabel(a)).toBe('Alice Nguyen')
    expect(actorSecondary(a)).toBe('alice@acme.dev')
    expect(actorInitials(actorLabel(a))).toBe('AN')
  })

  it('falls back to the name (email) with no secondary', () => {
    const a = withActor({ type: 'user', name: 'priya@acme.dev', email: 'priya@acme.dev' })
    expect(actorLabel(a)).toBe('priya@acme.dev')
    expect(actorSecondary(a)).toBeUndefined()
    expect(actorInitials(actorLabel(a))).toBe('PR')
  })

  it('shortens service accounts and ignores blank display names', () => {
    const a = withActor({
      type: 'machine account',
      name: 'system:serviceaccount:ci:deployer',
      displayName: '  ',
    })
    expect(actorLabel(a)).toBe('deployer')
    expect(actorSecondary(a)).toBe('system:serviceaccount:ci:deployer')
  })

  it('maps actor names to display names for facets', () => {
    expect(
      actorDisplayNames([
        withActor({ type: 'user', name: 'a@x.io', displayName: 'Ann Lee' }),
        withActor({ type: 'user', name: 'b@x.io' }),
      ]),
    ).toEqual({ 'a@x.io': 'Ann Lee' })
  })
})

describe('broken avatar memo', () => {
  afterEach(resetBrokenAvatars)

  it('remembers failures per URL', () => {
    expect(isAvatarBroken('https://lh3.example/a.png')).toBe(false)
    markAvatarBroken('https://lh3.example/a.png')
    expect(isAvatarBroken('https://lh3.example/a.png')).toBe(true)
    expect(isAvatarBroken('https://lh3.example/b.png')).toBe(false)
  })
})
