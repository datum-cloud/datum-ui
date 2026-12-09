import { describe, expect, it } from 'vitest'
import { STAFF_DISPLAY_NAME } from '../utils/actor-kind'
import { isSafeHref } from '../utils/href'
import { ownValue } from '../utils/own'
import { actorDisplayNames, actorLabel, actorSecondary, summaryDisplayText, summarySegments } from '../utils/summary'
import { leakyStaffActivity } from './helpers'

describe('staff anonymity', () => {
  it('labels staff "Datum Support" whatever the actor name says', () => {
    const a = leakyStaffActivity()
    expect(actorLabel(a)).toBe(STAFF_DISPLAY_NAME)
    expect(actorSecondary(a)).toBeUndefined()
  })

  it('renders the staff actor\'s mention as plain "Datum Support", other people as usual', () => {
    const segments = summarySegments(leakyStaffActivity())
    const links = segments.filter(s => s.type === 'link')
    expect(links[0]).toMatchObject({ text: STAFF_DISPLAY_NAME, marker: STAFF_DISPLAY_NAME, staff: true, substituted: false })
    expect(links[2]).toMatchObject({ text: 'Bob', marker: 'bob@acme.dev' })
    expect(JSON.stringify(segments.map(s => [s.text, s.type === 'link' ? s.marker : '']))).not.toMatch(/jane/i)
    expect(summaryDisplayText(leakyStaffActivity())).toBe('Datum Support updated HTTPProxy api for Bob')
  })

  it('redacts the staff identity from plain summary text too', () => {
    const a = leakyStaffActivity()
    a.spec.links = []
    expect(summaryDisplayText(a)).toBe('Datum Support updated HTTPProxy api for bob@acme.dev')
  })

  it('never maps a staff name to a person\'s display name', () => {
    expect(actorDisplayNames([leakyStaffActivity()])).toEqual({ 'jane@datum.net': STAFF_DISPLAY_NAME })
  })
})

describe('safe hrefs', () => {
  it('allows http(s), protocol-relative, root-relative and relative hrefs', () => {
    for (const href of ['https://a.dev/x', 'http://a.dev', '//a.dev/x', '/projects/p', 'proxies/api', '../up', '#/hash', '?q=1'])
      expect(isSafeHref(href)).toBe(true)
  })

  it('refuses other schemes, however they are disguised', () => {
    for (const href of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', '\u0001javascript:x'])
      expect(isSafeHref(href)).toBe(false)
    expect(isSafeHref(undefined)).toBe(false)
  })
})

describe('own-property lookups', () => {
  it('ignores prototype keys', () => {
    const table: Record<string, string> = { cli: 'CLI' }
    expect(ownValue(table, 'cli')).toBe('CLI')
    expect(ownValue(table, 'constructor')).toBeUndefined()
    expect(ownValue(table, '__proto__')).toBeUndefined()
    expect(ownValue(table, 'toString')).toBeUndefined()
  })
})
