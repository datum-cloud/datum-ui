import { describe, expect, it } from 'vitest'
import { resourceMetaParts, resourceTitle } from '../utils/meta'

describe('resourceMetaParts', () => {
  it('never yields empty parts', () => {
    expect(resourceMetaParts({ kind: 'InstanceConsoleSession', name: '', namespace: 'default' })).toEqual([
      { key: 'kind', text: 'InstanceConsoleSession' },
      { key: 'namespace', text: 'ns/default' },
    ])
    expect(resourceMetaParts({ kind: ' ', name: 'web', namespace: '' })).toEqual([{ key: 'name', text: 'web' }])
    expect(resourceMetaParts(undefined)).toEqual([])
  })

  it('titles resources without blank segments', () => {
    expect(resourceTitle({ kind: 'Secret', name: '' })).toBe('Secret')
    expect(resourceTitle({ kind: '', name: '' })).toBe('Unknown resource')
  })
})
