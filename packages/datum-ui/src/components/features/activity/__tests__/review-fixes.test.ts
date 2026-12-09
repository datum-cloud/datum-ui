import { describe, expect, it } from 'vitest'
import { actorKind, actorTypeLabel } from '../utils/actor-kind'
import { isSafeHref } from '../utils/href'
import { ownValue } from '../utils/own'
import { actorDisplayNames, actorLabel, actorSecondary, summaryDisplayText } from '../utils/summary'
import { legacyStaffActivity } from './helpers'

describe('a leftover staff actor type', () => {
  it('is a person like any other, under the name the record carries', () => {
    const a = legacyStaffActivity()
    expect(actorKind(a)).toBe('person')
    expect(actorTypeLabel(a)).toBe('User')
    expect(actorLabel(a)).toBe('Jane Staff')
    expect(actorSecondary(a)).toBe('jane@datum.net')
    expect(summaryDisplayText(a)).toBe('Jane Staff updated HTTPProxy api for Bob')
    expect(actorDisplayNames([a])).toEqual({ 'jane@datum.net': 'Jane Staff' })
  })

  it('keeps the summary as written when nothing links the names', () => {
    const a = legacyStaffActivity()
    a.spec.links = []
    expect(summaryDisplayText(a)).toBe('jane@datum.net updated HTTPProxy api for bob@acme.dev')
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
