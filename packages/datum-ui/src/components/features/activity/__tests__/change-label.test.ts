import { describe, expect, it } from 'vitest'
import { changeLabel, humanize, pathSegments } from '../utils/change-label'

describe('changeLabel', () => {
  it.each([
    ['spec.rules[0].matches[0].path.value', 'Path'],
    ['spec.replicas', 'Replicas'],
    ['tls.certificateRef.name', 'Certificate ref'],
    ['spec.hostnames[1]', 'Hostnames'],
    ['spec.placements[0].scaleSettings.minReplicas', 'Min replicas'],
    ['spec.template.spec.runtime.sandbox.containers[0].image', 'Image'],
    ['spec.virtualhost.fqdn', 'FQDN'],
    ['spec.sinks[0].target.endpoint', 'Endpoint'],
    ['metadata.labels.team', 'Team'],
    ['metadata.labels["app.kubernetes.io/name"]', 'app.kubernetes.io/name'],
    ['data.tls.crt', 'CRT'],
    ['spec.max_surge', 'Max surge'],
    ['value', 'Value'],
    ['', 'Value'],
  ])('%s → %s', (path, label) => {
    expect(changeLabel(path)).toBe(label)
  })
})

describe('helpers', () => {
  it('splits dotted and bracketed paths', () => {
    expect(pathSegments('a.b[0][\'x.y/z\'].c')).toEqual(['a', 'b', '0', 'x.y/z', 'c'])
    expect(pathSegments('a[ "k" ].b')).toEqual(['a', 'k', 'b'])
  })

  it('humanises camelCase, acronyms and separators', () => {
    expect(humanize('certificateRef')).toBe('Certificate ref')
    expect(humanize('backendTLSPolicy')).toBe('Backend TLS policy')
    expect(humanize('ip-address')).toBe('IP address')
  })
})
