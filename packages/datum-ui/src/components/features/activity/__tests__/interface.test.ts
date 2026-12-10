import type { Activity, ActivityActor, ActivityFilters } from '../types'
import type { ActivityUrlState, ActivityUrlStateOptions } from '../utils/url-state'
import { describe, expect, it } from 'vitest'
import { activityCelEnv, evaluateActivityCel } from '../fixtures/mock-cel'
import { actorKind, actorTypeLabel, isSystemActorName, serviceAccountName, systemActorNames } from '../utils/actor-kind'
import { buildActivityCel, matchActivity } from '../utils/filters'
import { interfaceLabel, interfaceName } from '../utils/interface'
import { actorLabel, actorSecondary } from '../utils/summary'
import { parseActivityUrlState, writeActivityUrlState } from '../utils/url-state'
import { makeActivity } from './helpers'

describe('interfaceLabel', () => {
  it('formats rows and the detail sheet', () => {
    expect(interfaceLabel({ type: 'cli', client: 'datumctl' })).toBe('via CLI · datumctl')
    expect(interfaceLabel({ type: 'console', client: 'ignored' })).toBe('via Console')
    expect(interfaceLabel({ type: 'mcp', client: 'datum-network-mcp' })).toBe(
      'via MCP · datum-network-mcp',
    )
    expect(interfaceLabel({ type: 'api' })).toBe('via API')
    expect(interfaceLabel({ type: 'unknown', client: 'x' })).toBeUndefined()
    expect(interfaceLabel({ type: 'controller', client: 'compute' })).toBeUndefined()
    // A controller's client is its internal name: only with system details.
    expect(interfaceLabel({ type: 'controller', client: 'compute' }, { forDetail: true })).toBeUndefined()
    expect(interfaceLabel({ type: 'controller', client: 'compute' }, { forDetail: true, systemDetails: true })).toBe(
      'Controller · compute',
    )
    expect(interfaceLabel({ type: 'terraform', client: 'tf' }, { forDetail: true })).toBe(
      'Terraform · tf',
    )
    expect(interfaceLabel(undefined)).toBeUndefined()
    expect(interfaceName('pulumi')).toBe('pulumi')
  })
})

function withActor(actor: ActivityActor, changeSource: 'human' | 'system' = 'human'): Activity {
  return {
    metadata: { name: 'a' },
    spec: { summary: 's', changeSource, actor, resource: { kind: 'K', name: 'n' } },
  }
}

describe('actor kinds', () => {
  it('has no special case for a staff type: it is a person under its own name', () => {
    const a = withActor({ type: 'staff', name: 'jane@datum.net', displayName: 'Jane Staff', uid: 's1' })
    expect(actorKind(a)).toBe('person')
    expect(actorLabel(a)).toBe('Jane Staff')
    expect(actorSecondary(a)).toBe('jane@datum.net')
    expect(actorTypeLabel(a)).toBe('User')
  })

  it('shows a controller as Datum, with no internal names', () => {
    const a = withActor({ type: 'controller', name: 'compute.datumapis.com/instance-controller' }, 'system')
    expect(actorKind(a)).toBe('system')
    expect(actorLabel(a)).toBe('Datum')
    expect(actorSecondary(a)).toBeUndefined()
    expect(actorTypeLabel(a)).toBe('Automatic change')
  })

  it('with system details, shows a controller by its own name, with the full name as secondary', () => {
    const details = { systemDetails: true }
    const a = withActor({ type: 'controller', name: 'compute.datumapis.com/instance-controller' }, 'system')
    expect(actorLabel(a, details)).toBe('instance-controller')
    expect(actorSecondary(a, details)).toBe('compute.datumapis.com/instance-controller')
    expect(actorTypeLabel(a, details)).toBe('System')
    expect(actorLabel(withActor({ type: 'controller', name: 'billing-controller' }, 'system'), details)).toBe('billing-controller')
    expect(actorSecondary(withActor({ type: 'controller', name: 'billing-controller' }, 'system'), details)).toBeUndefined()
  })

  it('tells platform automation apart from people and service accounts by name alone', () => {
    expect(isSystemActorName('compute.datumapis.com/instance-controller')).toBe(true)
    expect(isSystemActorName('system:kube-controller-manager')).toBe(true)
    expect(isSystemActorName('system:serviceaccount:ns:deployer')).toBe(false)
    expect(isSystemActorName('deployer@acme.iam.datumapis.com')).toBe(false)
    expect(isSystemActorName('alice@acme.dev')).toBe(false)
  })

  it('also treats names that loaded activities mark as automation as automation', () => {
    // No actor type: the change source says it is automation.
    const gateway = withActor({ type: '', name: 'gateway-controller' }, 'system')
    const person = withActor({ type: 'user', name: 'alice@acme.dev' }, 'human')
    const known = systemActorNames([gateway, person])
    expect([...known]).toEqual(['gateway-controller'])
    expect(isSystemActorName('gateway-controller')).toBe(false)
    expect(isSystemActorName('gateway-controller', known)).toBe(true)
    expect(isSystemActorName('alice@acme.dev', known)).toBe(false)
  })

  it('names service accounts by their local part, with the full username as secondary', () => {
    const a = withActor(
      { type: 'serviceaccount', name: 'deployer@acme-web.iam.datumapis.com' },
      'system',
    )
    expect(actorKind(a)).toBe('serviceaccount')
    expect(actorLabel(a)).toBe('deployer')
    expect(actorSecondary(a)).toBe('deployer@acme-web.iam.datumapis.com')
    expect(actorTypeLabel(a)).toBe('Service account')
    expect(serviceAccountName('system:serviceaccount:ci:bot')).toBe('bot')
  })

  it('classifies people and automation', () => {
    expect(actorKind(withActor({ type: 'user', name: 'a@x.io' }))).toBe('person')
    expect(actorKind(withActor({ type: 'controller', name: 'c' }, 'system'))).toBe('system')
    expect(actorKind(withActor({ type: 'system', name: 'c' }, 'system'))).toBe('system')
    expect(actorTypeLabel(withActor({ type: 'user', name: 'a@x.io' }))).toBe('User')
  })
})

describe('interface facet', () => {
  const act = makeActivity({ name: 'x' })
  act.spec.interface = { type: 'cli', client: 'datumctl' }
  const none = makeActivity({ name: 'y' })

  it('matches client-side exactly like the CEL', () => {
    const cases: ActivityFilters[] = [
      { interfaces: ['cli'] },
      { interfaces: ['console', 'api'] },
      { exclude: { interfaces: ['cli'] } },
      { exclude: { interfaces: ['mcp'] } },
    ]
    for (const filters of cases) {
      for (const a of [act, none]) {
        const server = evaluateActivityCel(buildActivityCel({ filters })!, activityCelEnv(a))
        expect([filters, a.metadata.name, matchActivity(a, { filters }) === 'match']).toEqual([
          filters,
          a.metadata.name,
          server,
        ])
      }
    }
    expect(buildActivityCel({ filters: { interfaces: ['cli'] } })).toBe('spec.interface.type == \'cli\'')
  })

  it('round-trips through the URL as interface / not_interface, dropping unknown values', () => {
    const options: ActivityUrlStateOptions = { defaultFilters: { changeSource: 'all' } }
    const state: ActivityUrlState = {
      filters: { changeSource: 'all', interfaces: ['cli'], exclude: { interfaces: ['mcp'] } },
      timeRange: { start: 'now-7d' },
      groupByResource: false,
      selectedName: null,
    }
    const params = writeActivityUrlState(new URLSearchParams(), state, options)
    expect(params.toString()).toBe('interface=cli&not_interface=mcp')
    expect(parseActivityUrlState(params, options)).toEqual(state)
    expect(
      parseActivityUrlState(new URLSearchParams('interface=bogus&interface=api'), options).filters
        .interfaces,
    ).toEqual(['api'])
  })
})
