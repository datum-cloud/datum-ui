/// <reference types="@testing-library/jest-dom/vitest" />
import type { ReactNode } from 'react'
import type { ActivityRootProps } from '../components/types'
import type { ActivityFixtureClient } from '../fixtures'
import type { ActivityFilters, Activity as ActivityRecord } from '../types'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Activity } from '../activity'
import { ActivityApiError } from '../client/errors'
import { createActivityFixtureClient, createActivityFixtures, nextLiveActivityFixture } from '../fixtures'
import { useActivityUrlState } from '../hooks/use-activity-url-state'
import { legacyStaffActivity, makeActivity } from './helpers'

const scope = { type: 'project', projectId: 'acme-web' } as const

function fixtureClient(options: Parameters<typeof createActivityFixtureClient>[0] = {}): ActivityFixtureClient {
  return createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 0, ...options })
}

function renderRoot(children: ReactNode, props: Partial<ActivityRootProps> = {}, client = fixtureClient()) {
  // Most tests want every fixture row, system activity included; the default
  // (system hidden) has its own tests.
  const utils = render(
    <Activity.Root client={client} scope={scope} defaultFilters={{}} {...props}>
      {children}
    </Activity.Root>,
  )
  return { ...utils, client }
}

const rows = () => screen.queryAllByRole('article')

/** Feed rows plus (when a detail is mounted) the row's open button. */
async function waitForRows() {
  await waitFor(() => expect(rows().length).toBeGreaterThan(0))
  return rows()
}

/** The Filter button, whatever its count. */
const filterButton = () => screen.getByRole('button', { name: /^Filter( \d+)?$/ })
const filterRows = () => screen.queryAllByRole('group', { name: /^Filter \d+$/ })

/** Pick an item of one of a filter row's selects (Field, Operator). */
async function chooseIn(user: ReturnType<typeof userEvent.setup>, row: HTMLElement, control: string, option: string) {
  await user.click(within(row).getByRole('combobox', { name: control }))
  await user.click(await screen.findByRole('option', { name: option }))
}

/** Open a filter row's value list. */
async function openValues(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
  await user.click(within(row).getByRole('button', { name: /^Value/ }))
  return screen.findByRole('listbox')
}

// Day headings and relative times follow the local calendar date, and most
// fixtures here are built from Date.now(). Near midnight those fixtures fall
// under Yesterday, which turns their times into clock times and splits a
// thread across day sections. Pin only Date, so timers stay real for waitFor
// and userEvent, to make the suite independent of the wall clock.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('activity feed', () => {
  it('shows skeletons, then rows in day sections with actor names', async () => {
    renderRoot(<Activity.Feed />)
    // The space is held at once; nothing is drawn yet (see "loading states").
    expect(document.querySelector('[data-slot="activity-skeleton"]')).toHaveAttribute('data-state', 'pending')
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-skeleton"]')).toBeNull()
    expect(screen.getByRole('heading', { name: /Today/ })).toBeInTheDocument()
    // Display names replace the verified email in summaries.
    expect(screen.getAllByText('Alice Nguyen').length).toBeGreaterThan(0)
  })

  it('folds runs of system changes behind "+N similar"', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Feed />)
    await waitForRows()
    const toggle = screen.getAllByRole('button', { name: /\+\d+ similar/ })[0]!
    const before = rows().length
    await user.click(toggle)
    expect(rows().length).toBeGreaterThan(before)
    expect(screen.getAllByRole('button', { name: 'Hide similar' }).length).toBeGreaterThan(0)
  })

  it('limits a compact panel to N rows and adds a View all link', async () => {
    renderRoot(<Activity.Feed density="compact" limit={3} viewAll={{ href: '/activity' }} />)
    await waitForRows()
    expect(rows()).toHaveLength(3)
    expect(screen.queryByRole('heading', { name: /Today/ })).toBeNull()
    expect(screen.getByRole('link', { name: /View all activity/ })).toHaveAttribute('href', '/activity')
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })

  it('hides the verb chip by default and shows it on request', async () => {
    const { unmount } = renderRoot(<Activity.Feed />)
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-verb"]')).toBeNull()
    unmount()
    renderRoot(<Activity.Feed verb />)
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-verb"]')).not.toBeNull()
  })

  it('renders the empty, forbidden and error states', async () => {
    const empty = renderRoot(<Activity.Feed />, {}, fixtureClient({ scenario: 'empty' }))
    expect(await screen.findByText('No activity yet')).toBeInTheDocument()
    empty.unmount()

    const forbidden = renderRoot(<Activity.Feed />, {}, fixtureClient({ scenario: 'forbidden' }))
    expect(await screen.findByText('You don\'t have access to this activity')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    forbidden.unmount()

    renderRoot(<Activity.Feed />, {}, fixtureClient({ scenario: 'error' }))
    expect(await screen.findByText('Couldn\'t load activity', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('activity filters', () => {
  it('hides system activity by default, behind a removable chip that the display options can restore', async () => {
    const user = userEvent.setup()
    render(
      <Activity.Root client={fixtureClient()} scope={scope}>
        <Activity.Toolbar />
        <Activity.Feed />
      </Activity.Root>,
    )
    await waitForRows()
    const systemRows = () => document.querySelectorAll('article [data-kind="system"]').length
    expect(systemRows()).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Remove hide system activity' }))
    await waitFor(() => expect(systemRows()).toBeGreaterThan(0))
    expect(screen.queryByText('Hide system activity')).toBeNull()
    // Nothing is filtered now, so the chip row is gone.
    expect(document.querySelector('[data-slot="activity-active-filters"]')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Display options' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Show system activity', checked: true }))
    await waitFor(() => expect(systemRows()).toBe(0))
    expect(screen.getByRole('button', { name: 'Remove hide system activity' })).toBeInTheDocument()

    // And back on from the same switch.
    await user.click(screen.getByRole('button', { name: 'Display options' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Show system activity', checked: false }))
    await waitFor(() => expect(systemRows()).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Remove hide system activity' })).toBeNull()
  })

  it('offers "Show system activity" only where the change source is the reader\'s to set', async () => {
    const user = userEvent.setup()
    const options = async () => {
      await user.click(screen.getByRole('button', { name: 'Display options' }))
      return (await screen.findAllByRole('menuitemcheckbox')).map(item => item.textContent)
    }
    const locked = renderRoot(<Activity.Toolbar />, { lockedFilters: { changeSource: 'human' } })
    expect(await options()).toEqual(['Group by resource'])
    locked.unmount()

    const without = renderRoot(<Activity.Toolbar controls={['kind', 'actor']} />)
    expect(await options()).toEqual(['Group by resource'])
    without.unmount()

    // "System only" can be set by the host; the switch only ever leaves it
    // for "people only", and never offers it.
    renderRoot(<Activity.Toolbar />, { defaultFilters: { changeSource: 'system' } })
    expect(await options()).toEqual(['Group by resource', 'Show system activity'])
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Show system activity', checked: true }))
    expect(await screen.findByRole('button', { name: 'Remove hide system activity' })).toBeInTheDocument()
  })

  it('clears every filter, the default one included', async () => {
    const user = userEvent.setup()
    render(
      <Activity.Root client={fixtureClient()} scope={scope} defaultFilters={{ changeSource: 'human', kinds: ['Secret'] }}>
        <Activity.Toolbar />
        <Activity.Feed />
      </Activity.Root>,
    )
    await waitForRows()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(document.querySelector('[data-slot="activity-active-filters"]')).toBeNull())
  })

  it('narrows to one resource type from the Filter button and shows a removable chip', async () => {
    const user = userEvent.setup()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
    )
    await waitForRows()
    await user.click(filterButton())
    // One blank row on the first field; every rule is joined by "and".
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    const row = () => filterRows()[0]!
    expect(within(row()).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Action')
    expect(screen.queryByRole('combobox', { name: 'Conjunction' })).toBeNull()

    await chooseIn(user, row(), 'Field', 'Resource type')
    expect(within(row()).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('is any of')
    const list = await openValues(user, row())
    // Values carry the counts the facets returned.
    const secret = await within(list).findByRole('option', { name: /^Secret/ })
    expect(secret).toHaveTextContent(/^Secret\d+$/)
    await user.click(secret)
    await user.keyboard('{Escape}{Escape}')

    await waitFor(() => {
      expect(rows().length).toBeGreaterThan(0)
      for (const row of rows())
        expect(row.textContent).toMatch(/Secret/)
    })
    expect(filterButton()).toHaveAccessibleName('Filter 1')
    const remove = screen.getByRole('button', { name: 'Remove resource type Secret' })
    await user.click(remove)
    await waitFor(() => expect(rows().some(row => !/Secret/.test(row.textContent ?? ''))).toBe(true))
    expect(filterButton()).toHaveAccessibleName('Filter')
  })

  it('offers only "is any of" and "is none of", and excludes with the second', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { onFiltersChange },
    )
    await waitForRows()
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    const row = () => filterRows()[0]!
    // Opening on a blank row is not a filter change.
    expect(onFiltersChange).not.toHaveBeenCalled()

    await chooseIn(user, row(), 'Field', 'Resource type')
    await user.click(within(row()).getByRole('combobox', { name: 'Operator' }))
    expect((await screen.findAllByRole('option')).map(o => o.textContent)).toEqual(['is any of', 'is none of'])
    await user.click(screen.getByRole('option', { name: 'is none of' }))
    expect(onFiltersChange).not.toHaveBeenCalled()

    const list = await openValues(user, row())
    await user.click(await within(list).findByRole('option', { name: /^Secret/ }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ exclude: { kinds: ['Secret'] } })
    await user.keyboard('{Escape}{Escape}')
    await waitFor(() => {
      expect(rows().length).toBeGreaterThan(0)
      for (const row of rows())
        expect(row.textContent).not.toMatch(/Secret/)
    })
    expect(screen.getByRole('button', { name: 'Remove resource type is not Secret' })).toBeInTheDocument()

    // Switching the operator moves the values from one list to the other.
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    await chooseIn(user, row(), 'Operator', 'is any of')
    expect(onFiltersChange).toHaveBeenLastCalledWith({ kinds: ['Secret'] })
  })

  it('merges two rules on the same field and operator into one list', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    renderRoot(
      <>
        <Activity.Filters />
        <Activity.ActiveFilters />
        <Activity.Feed />
      </>,
      { onFiltersChange },
    )
    await waitForRows()
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    let list = await openValues(user, filterRows()[0]!)
    await user.click(await within(list).findByRole('option', { name: 'Created' }))
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    await waitFor(() => expect(filterRows()).toHaveLength(2))
    list = await openValues(user, filterRows()[1]!)
    await user.click(await within(list).findByRole('option', { name: 'Deleted' }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ verbs: ['create', 'delete'] })
    // Both rows stay as written while the editor is open…
    expect(filterRows()).toHaveLength(2)
    await user.keyboard('{Escape}{Escape}')
    await waitFor(() => expect(filterRows()).toHaveLength(0))
    // …and reopen as the one list they are.
    expect(filterButton()).toHaveAccessibleName('Filter 1')
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    expect(within(filterRows()[0]!).getByRole('button', { name: 'Value: Created, Deleted' })).toBeInTheDocument()
  })

  it('shows the filters it was given, and its × clears them but not the search or the system switch', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      {
        defaultFilters: { changeSource: 'human', search: 'proxy', names: ['api-gateway'], kinds: ['HTTPProxy'], exclude: { actors: ['ben@acme.dev'] } },
        onFiltersChange,
      },
    )
    expect(filterButton()).toHaveAccessibleName('Filter 2')
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(2))
    expect(within(filterRows()[0]!).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Resource type')
    expect(within(filterRows()[0]!).getByRole('button', { name: 'Value: HTTPProxy' })).toBeInTheDocument()
    expect(within(filterRows()[1]!).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Actor')
    expect(within(filterRows()[1]!).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('is none of')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(filterRows()).toHaveLength(0))

    await user.click(screen.getByRole('button', { name: 'Clear filter rules' }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ changeSource: 'human', search: 'proxy', names: ['api-gateway'] })
    expect(filterButton()).toHaveAccessibleName('Filter')
  })

  it('follows a chip removed while the editor is open', async () => {
    const user = userEvent.setup()
    function Controlled() {
      const [filters, setFilters] = useState<ActivityFilters>({ kinds: ['Secret', 'Domain'] })
      return (
        <Activity.Root client={fixtureClient()} scope={scope} filters={filters} onFiltersChange={setFilters}>
          <button type="button" onClick={() => setFilters({ kinds: ['Domain'], exclude: { actors: ['ben@acme.dev'] } })}>Elsewhere</button>
          <Activity.Filters />
        </Activity.Root>
      )
    }
    render(<Controlled />)
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    expect(filterRows()).toHaveLength(2)

    // Stands in for anything outside the editor changing the filters.
    fireEvent.click(screen.getByRole('button', { name: 'Elsewhere', hidden: true }))
    await waitFor(() => expect(filterRows()).toHaveLength(3))
    expect(within(filterRows()[0]!).getByRole('button', { name: 'Value: Domain' })).toBeInTheDocument()
    // The unfinished row is still there, and the new exclusion got a row.
    expect(within(filterRows()[1]!).getByRole('button', { name: 'Value' })).toBeInTheDocument()
    expect(within(filterRows()[2]!).getByRole('combobox', { name: 'Operator' })).toHaveTextContent('is none of')
  })

  it('opens on a blank row when the host hands it new, equal filters on every render', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    function Host() {
      const [tick, setTick] = useState(0)
      return (
        <Activity.Root client={client} scope={scope} filters={{ changeSource: 'all' }} onFiltersChange={() => {}}>
          <button type="button" onClick={() => setTick(tick + 1)}>Rerender</button>
          <Activity.Filters />
        </Activity.Root>
      )
    }
    render(<Host />)
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    expect(within(filterRows()[0]!).getByRole('combobox', { name: 'Field' })).toHaveTextContent('Action')
    expect(within(filterRows()[0]!).getByRole('button', { name: 'Value' })).toHaveTextContent('Select…')
    for (let i = 0; i < 3; i++)
      fireEvent.click(screen.getByRole('button', { name: 'Rerender', hidden: true }))
    expect(filterRows()).toHaveLength(1)
    // The starter row is nothing to clear.
    expect(screen.getByRole('button', { name: 'Add filter' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull()
  })

  it('closes when the last row is removed or everything is cleared, and reopens on a blank row', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { defaultFilters: { changeSource: 'all', kinds: ['Secret'] }, onFiltersChange },
    )
    await waitForRows()
    const closed = () => waitFor(() => expect(filterRows()).toHaveLength(0))
    const openOnBlank = async () => {
      await user.click(filterButton())
      await waitFor(() => expect(filterRows()).toHaveLength(1))
      expect(within(filterRows()[0]!).getByRole('button', { name: 'Value' })).toHaveTextContent('Select…')
    }

    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    await user.click(within(filterRows()[0]!).getByRole('button', { name: 'Remove filter' }))
    await closed()
    expect(onFiltersChange).toHaveBeenLastCalledWith({ changeSource: 'all' })
    expect(filterButton()).toHaveAccessibleName('Filter')

    // Reopening starts over; removing the blank row closes without touching the filters.
    await openOnBlank()
    onFiltersChange.mockClear()
    await user.click(within(filterRows()[0]!).getByRole('button', { name: 'Remove filter' }))
    await closed()
    expect(onFiltersChange).not.toHaveBeenCalled()

    // "Clear all filters" closes as well.
    await openOnBlank()
    const list = await openValues(user, filterRows()[0]!)
    await user.click(await within(list).findByRole('option', { name: 'Created' }))
    await user.keyboard('{Escape}')
    await user.click(await screen.findByRole('button', { name: 'Clear all filters' }))
    await closed()
    expect(onFiltersChange).toHaveBeenLastCalledWith({ changeSource: 'all' })
    await openOnBlank()
  })

  it('leaves out locked fields and follows the controls prop', async () => {
    const user = userEvent.setup()
    const fieldOptions = async () => {
      await user.click(filterButton())
      await waitFor(() => expect(filterRows()).toHaveLength(1))
      await user.click(within(filterRows()[0]!).getByRole('combobox', { name: 'Field' }))
      return (await screen.findAllByRole('option')).map(o => o.textContent)
    }
    const all = renderRoot(<Activity.Filters />)
    expect(await fieldOptions()).toEqual(['Action', 'Resource type', 'Actor', 'Interface'])
    all.unmount()

    const locked = renderRoot(<Activity.Filters />, { lockedFilters: { kinds: ['Secret'], changeSource: 'human' } })
    expect(await fieldOptions()).toEqual(['Action', 'Actor', 'Interface'])
    locked.unmount()

    const picked = renderRoot(<Activity.Filters controls={['actor', 'verb', 'changeSource']} />)
    expect(await fieldOptions()).toEqual(['Actor', 'Action'])
    picked.unmount()

    // Nothing to offer: no button at all.
    renderRoot(<Activity.Filters controls={['changeSource']} />)
    expect(screen.queryByRole('button', { name: /^Filter/ })).toBeNull()
  })

  it('counts values from the loaded rows when the client has no facets', async () => {
    const user = userEvent.setup()
    const base = fixtureClient({
      activities: [
        makeActivity({ name: 'a', timestamp: new Date(Date.now() - 60_000).toISOString(), kind: 'Secret' }),
        makeActivity({ name: 'b', timestamp: new Date(Date.now() - 120_000).toISOString(), kind: 'Secret' }),
        makeActivity({ name: 'c', timestamp: new Date(Date.now() - 180_000).toISOString(), kind: 'Domain' }),
      ],
    })
    const client = { list: base.list.bind(base) }
    renderRoot(
      <>
        <Activity.Filters controls={['kind']} />
        <Activity.Feed />
      </>,
      {},
      client as typeof base,
    )
    await waitForRows()
    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    const list = await openValues(user, filterRows()[0]!)
    expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual(['Secret2', 'Domain1'])
  })

  it('applies "Only this" from the row menu', async () => {
    const user = userEvent.setup()
    // With system details, so the first (automated) row offers its actor.
    renderRoot(
      <>
        <Activity.Filters />
        <Activity.ActiveFilters />
        <Activity.Feed />
      </>,
      { showSystemDetails: true },
    )
    await waitForRows()
    await user.click(screen.getAllByRole('button', { name: 'Filter by this activity' })[0]!)
    await user.click((await screen.findAllByRole('menuitem', { name: 'Only this' }))[0]!)
    expect(await screen.findByRole('button', { name: /^Remove actor / })).toBeInTheDocument()
    // The Filter button counts it too.
    expect(filterButton()).toHaveAccessibleName('Filter 1')
  })
})

describe('activity detail', () => {
  it('opens the detail from a row, with changes, and never the raw object by default', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    renderRoot(
      <>
        <Activity.Feed />
        <Activity.Detail />
      </>,
      {},
      client,
    )
    await waitForRows()
    const withChanges = client.activities.find(a => a.spec.changes?.length)!
    const row = document.querySelector<HTMLElement>(`article[data-activity="${withChanges.metadata.name}"]`)!
    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))

    const dialog = await screen.findByRole('dialog')
    // The sentence is the title; changes are a Field / Before / After table.
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(/updated/)
    expect(within(dialog).getByText('Changes')).toBeInTheDocument()
    expect(within(dialog).getByRole('columnheader', { name: 'Before' })).toBeInTheDocument()
    expect(within(dialog).getByRole('columnheader', { name: 'After' })).toBeInTheDocument()
    expect(within(dialog).queryByText('Raw object')).toBeNull()
  })

  it('shows the raw object only when asked', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    const first = client.activities[0]!
    renderRoot(<Activity.Detail rawObject />, { defaultSelectedName: first.metadata.name }, client)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Raw object')).toBeInTheDocument())
    await user.click(within(dialog).getByRole('button', { name: 'Show' }))
    expect(within(dialog).getByText(new RegExp(`"name": "${first.metadata.name}"`))).toBeInTheDocument()
  })

  it('makes rows clickable only when a detail or onItemClick exists', async () => {
    const { unmount } = renderRoot(<Activity.Feed />)
    await waitForRows()
    expect(screen.queryAllByRole('button', { name: /^Show details:/ })).toHaveLength(0)
    unmount()

    const onItemClick = vi.fn()
    const user = userEvent.setup()
    renderRoot(<Activity.Feed onItemClick={onItemClick} />)
    await waitForRows()
    await user.click(screen.getAllByRole('button', { name: /^Show details:/ })[0]!)
    expect(onItemClick).toHaveBeenCalledTimes(1)
  })

  it('shows an activity still typed "staff" as an ordinary person', async () => {
    const user = userEvent.setup()
    const legacy = legacyStaffActivity('legacy')
    legacy.metadata.creationTimestamp = new Date(Date.now() - 60_000).toISOString()
    renderRoot(
      <>
        <Activity.Filters />
        <Activity.Feed />
        <Activity.Detail />
      </>,
      {},
      fixtureClient({ activities: [legacy] }),
    )
    await waitForRows()
    const row = document.querySelector<HTMLElement>('article[data-activity="legacy"]')!
    // The name the record carries, an ordinary avatar, no disclosure.
    expect(row.querySelector('p')!.textContent).toBe('Jane Staff updated HTTPProxy api for Bob')
    expect(row.querySelector('[data-slot="activity-actor-mark"]')).toHaveAttribute('data-kind', 'person')
    expect(row.textContent).not.toMatch(/Datum Support|Staff access/)

    // It can be filtered by, like anyone.
    await user.click(within(row).getByRole('button', { name: 'Filter by this activity' }))
    expect(await screen.findByText('Actor: Jane Staff')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Jane Staff', { selector: '[data-slot="activity-detail-actor"]' })).toBeInTheDocument()
    expect(within(dialog).getByText('jane@datum.net · User')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Filter by this actor' })).toBeInTheDocument()
    expect(dialog.textContent).not.toMatch(/Datum Support|Datum staff|Staff access/)
  })
})

describe('activity links', () => {
  it('links resolved mentions and leaves the rest as text', async () => {
    const resolveLink = vi.fn(({ resource }: { resource: { kind: string, name: string } }) =>
      resource.kind === 'HTTPProxy' ? { href: `/proxies/${resource.name}` } : null)
    renderRoot(<Activity.Feed />, { resolveLink })
    await waitForRows()
    // The kind is a plain word; the name is the link.
    const links = screen.getAllByRole('link', { name: 'api-gateway' })
    expect(links[0]).toHaveAttribute('href', '/proxies/api-gateway')
    expect(screen.queryByRole('link', { name: 'tls-cert' })).toBeNull()
    expect(screen.getAllByText('tls-cert').length).toBeGreaterThan(0)
  })
})

describe('activity summary', () => {
  it('shows the latest activity on one line', async () => {
    const client = fixtureClient()
    renderRoot(<Activity.Summary />, { pageSize: 1 }, client)
    const line = await screen.findByText((_, el) => el?.getAttribute('data-state') === 'ready')
    expect(line).toBeInTheDocument()
    expect(line.textContent).toMatch(/ago/)
  })

  it('says when there is nothing yet', async () => {
    renderRoot(<Activity.Summary />, {}, fixtureClient({ scenario: 'empty' }))
    expect(await screen.findByText('No recent activity')).toBeInTheDocument()
  })
})

describe('activity live arrivals', () => {
  it('holds arrivals behind an "N new" pill while scrolled away, and shows them on click', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    renderRoot(<Activity.Feed />, { defaultLive: true }, client)
    await waitForRows()
    await waitFor(() => expect(client.watchers).toBeGreaterThan(0))

    // Scroll the top of the list out of view.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: -200,
      bottom: -199,
      left: 0,
      right: 0,
      width: 0,
      height: 1,
      x: 0,
      y: -200,
      toJSON: () => ({}),
    } as DOMRect)

    const arrival: ActivityRecord = nextLiveActivityFixture()
    act(() => client.emit(arrival))
    const pill = await screen.findByRole('button', { name: '1 new activity' })
    expect(document.querySelector(`article[data-activity="${arrival.metadata.name}"]`)).toBeNull()

    vi.restoreAllMocks()
    await user.click(pill)
    await waitFor(() => expect(document.querySelector(`article[data-activity="${arrival.metadata.name}"]`)).not.toBeNull())
    expect(screen.queryByRole('button', { name: /new activit/ })).toBeNull()
  })

  it('inserts arrivals at once when the top is in view and announces them', async () => {
    const client = fixtureClient()
    renderRoot(<Activity.Feed />, { defaultLive: true }, client)
    await waitForRows()
    await waitFor(() => expect(client.watchers).toBeGreaterThan(0))
    const arrival = nextLiveActivityFixture()
    act(() => client.emit(arrival))
    await waitFor(() => expect(document.querySelector(`article[data-activity="${arrival.metadata.name}"]`)).not.toBeNull())
    expect(document.querySelector('[data-slot="activity-announcer"]')?.textContent).toMatch(/1 new activity/)
  })
})

describe('activity URL state', () => {
  function UrlHarness({ client }: { client: ActivityFixtureClient }) {
    const [params, setParams] = useState(() => new URLSearchParams())
    const view = useActivityUrlState({
      searchParams: params,
      setSearchParams: update => setParams(prev => update(prev)),
    })
    return (
      <>
        <output data-testid="url">{params.toString()}</output>
        <Activity.Root client={client} scope={scope} {...view}>
          <Activity.Toolbar />
          <Activity.Feed />
          <Activity.Detail />
        </Activity.Root>
      </>
    )
  }

  it('opens the Filter editor on a blank row with URL-backed filters', async () => {
    const user = userEvent.setup()
    render(<UrlHarness client={fixtureClient()} />)
    await waitForRows()
    await user.click(screen.getByRole('button', { name: 'Remove hide system activity' }))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('source=all'))

    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    expect(within(filterRows()[0]!).getByRole('button', { name: 'Value' })).toHaveTextContent('Select…')
    await user.click(screen.getByRole('button', { name: 'Add filter' }))
    expect(filterRows()).toHaveLength(2)
    // Unfinished rows are not filters: the URL is untouched.
    expect(screen.getByTestId('url').textContent).toBe('source=all')

    const list = await openValues(user, filterRows()[1]!)
    await user.click(await within(list).findByRole('option', { name: 'Deleted' }))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('source=all&verbs=delete'))
    // The first, still blank row survives the URL round trip.
    expect(filterRows()).toHaveLength(2)
  })

  it('writes filters and the open detail to the query string', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    render(<UrlHarness client={client} />)
    await waitForRows()
    // The default (system hidden) isn't written; showing system activity is.
    expect(screen.getByTestId('url').textContent).toBe('')
    await user.click(screen.getByRole('button', { name: 'Remove hide system activity' }))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toContain('source=all'))

    await waitForRows()
    const row = rows()[0]!
    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toContain(`activity=${row.getAttribute('data-activity')}`))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

describe('activity fixtures', () => {
  it('include people, a service account, controllers and a change with field changes, in one tenant', () => {
    const items = createActivityFixtures()
    expect(new Set(items.map(a => a.spec.actor.type))).toEqual(new Set(['user', 'serviceaccount', 'controller']))
    expect(items.some(a => (a.spec.changes?.length ?? 0) > 0)).toBe(true)
    expect(new Set(items.map(a => a.spec.tenant?.name)).size).toBe(1)
  })
})

describe('review regressions', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

  it('renders an unknown interface named like a prototype key without crashing', async () => {
    const odd = makeActivity({ name: 'odd', timestamp: minutesAgo(1), actor: 'constructor' })
    odd.spec.interface = { type: 'constructor', client: 'x' }
    const proto = makeActivity({ name: 'proto', timestamp: minutesAgo(2), actor: '__proto__' })
    proto.spec.interface = { type: '__proto__' }
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { defaultFilters: { actors: ['constructor'], verbs: ['toString' as never] } },
      fixtureClient({ activities: [odd, proto] }),
    )
    expect(await screen.findByRole('button', { name: /Remove actor constructor/ })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('article[data-activity]').length).toBeGreaterThan(0))
    // Interfaces it doesn't know get no tag rather than a made-up one.
    expect(document.querySelector('[data-slot="activity-interface-tag"]')).toBeNull()
  })

  it('names each row once: the open button carries the summary, the article doesn\'t', async () => {
    renderRoot(
      <>
        <Activity.Feed />
        <Activity.Detail />
      </>,
    )
    const [row] = await waitForRows()
    expect(row!.hasAttribute('aria-label')).toBe(false)
    expect(within(row!).getByRole('button', { name: /^Show details:/ })).toBeInTheDocument()
  })

  it('refuses unsafe hrefs from resolveLink and ViewAll', async () => {
    renderRoot(
      <Activity.Feed density="compact" limit={3} viewAll={{ href: 'javascript:alert(1)' }} />,
      { resolveLink: () => ({ href: 'javascript:alert(1)' }) },
    )
    await waitForRows()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.queryByText(/View all activity/)).toBeNull()
  })
})

describe('redesign', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

  function cliActivity() {
    const a = makeActivity({
      name: 'cli',
      // Half a minute of slack: the shared clock ticks every 30s.
      timestamp: minutesAgo(3.5),
      actor: 'alice@acme.dev',
      kind: 'HTTPProxy',
      resourceName: 'api',
      summary: 'alice@acme.dev updated HTTPProxy api',
      links: [
        { marker: 'alice@acme.dev', resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: 'u-alice' }, displayName: 'Alice Nguyen' },
        { marker: 'HTTPProxy api', resource: { kind: 'HTTPProxy', name: 'api' } },
      ],
    })
    a.spec.actor.displayName = 'Alice Nguyen'
    a.spec.interface = { type: 'cli', client: 'datumctl' }
    return a
  }

  it('renders a row as one sentence with a compact time, the interface tagged beside it and on the mark', async () => {
    const consoleRow = makeActivity({ name: 'console', timestamp: minutesAgo(125), actor: 'bob@acme.dev' })
    consoleRow.spec.interface = { type: 'console' }
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities: [cliActivity(), consoleRow] }))
    await waitForRows()
    const row = document.querySelector<HTMLElement>('article[data-activity="cli"]')!
    // The sentence is only the sentence; the interface is a tag beside the time.
    expect(row.querySelector('p')!.textContent).toBe('Alice Nguyen updated HTTPProxy api')
    expect(row.querySelector('p')!.className).not.toMatch(/truncate/)
    expect(within(row).getByText('3m')).toBeInTheDocument()
    const tag = row.querySelector<HTMLElement>('[data-slot="activity-interface-tag"]')!
    expect(tag).toHaveAttribute('data-interface', 'cli')
    expect(tag.textContent).toBe('via CLI')
    expect(within(row).getByRole('img', { name: 'via CLI' })).toHaveAttribute('data-interface', 'cli')
    // No second line of metadata.
    expect(row.textContent).not.toMatch(/ns\/default|System|Human/)

    const other = document.querySelector<HTMLElement>('article[data-activity="console"]')!
    expect(within(other).getByText('2h')).toBeInTheDocument()
    expect(other.querySelector('[data-slot="activity-interface-tag"]')).toBeNull()
    expect(within(other).queryByRole('img')).toBeNull()
  })

  it('uses sentence-case day headers without counts, and marks the end of the feed', async () => {
    renderRoot(<Activity.Feed />)
    await waitForRows()
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument()
    // The fixtures fit in two pages; scroll loading isn't available in jsdom.
    const more = screen.queryByRole('button', { name: 'Load more' })
    if (more)
      await userEvent.click(more)
    expect(await screen.findByText('End of activity')).toBeInTheDocument()
  })

  it('puts the time inline in compact rows and merges similar events', async () => {
    const a = makeActivity({ name: 'a', timestamp: minutesAgo(1.5) })
    const b = makeActivity({ name: 'b', timestamp: minutesAgo(2.5) })
    const c = makeActivity({ name: 'c', timestamp: minutesAgo(3), resourceName: 'other' })
    renderRoot(<Activity.Feed density="compact" />, {}, fixtureClient({ activities: [a, b, c] }))
    await waitForRows()
    // a and b (same person, same resource, minutes apart) fold into one row.
    expect(rows().map(r => r.getAttribute('data-activity'))).toEqual(['a', 'c'])
    expect(screen.getByRole('button', { name: '+1 similar' })).toBeInTheDocument()
    expect(within(rows()[0]!).getByText('· 1m')).toBeInTheDocument()
    expect(screen.queryByText('End of activity')).toBeInTheDocument()
  })

  it('summarises as "Updated by <actor> · <time> ago", linking to the feed when given an href', async () => {
    renderRoot(<Activity.Summary href="/activity?names=api" />, {}, fixtureClient({ activities: [cliActivity()] }))
    const link = await screen.findByRole('link')
    expect(link).toHaveTextContent('Updated by Alice Nguyen · 3m ago')
    expect(link).toHaveAttribute('href', '/activity?names=api')
  })

  it('pauses and resumes live from the indicator', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    renderRoot(
      <>
        <Activity.LiveToggle />
        <Activity.Feed />
      </>,
      { defaultLive: true },
      client,
    )
    await waitForRows()
    const toggle = await screen.findByRole('button', { name: 'Live', pressed: true })
    await waitFor(() => expect(client.watchers).toBe(1))
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Paused', pressed: false })).toBeInTheDocument()
    await waitFor(() => expect(client.watchers).toBe(0))
  })

  it('hides the indicator where live can\'t work: a person\'s own activity', async () => {
    renderRoot(
      <>
        <Activity.LiveToggle />
        <Activity.Feed />
      </>,
      { defaultLive: true, scope: { type: 'user', userId: 'u1' } },
    )
    await waitForRows()
    expect(screen.queryByRole('button', { name: /^(Live|Paused)/ })).not.toBeInTheDocument()
  })

  it('hides the indicator and status once the server refuses the stream', async () => {
    const client = fixtureClient()
    client.watch = async function* () {
      throw new ActivityApiError(403, 'cannot watch resource "activities"')
    }
    renderRoot(
      <>
        <Activity.LiveToggle />
        <Activity.LiveStatus />
        <Activity.Feed />
      </>,
      { defaultLive: true },
      client,
    )
    await waitForRows()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^(Live|Paused)/ })).not.toBeInTheDocument())
    expect(document.querySelector('[data-slot="activity-live-status"]')).toBeNull()
  })

  it('groups by resource from the display options menu', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Explorer />)
    await waitForRows()
    await user.click(screen.getByRole('button', { name: 'Display options' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Group by resource' }))
    await waitFor(() => expect(document.querySelector('[data-slot="activity-group-header"]')).not.toBeNull())
  })

  it('filters by a value from its menu in the detail', async () => {
    const user = userEvent.setup()
    const client = fixtureClient({ activities: [cliActivity(), makeActivity({ name: 'other', timestamp: minutesAgo(9), actor: 'bob@acme.dev' })] })
    renderRoot(<Activity.Explorer />, {}, client)
    await waitForRows()
    const row = document.querySelector<HTMLElement>('article[data-activity="cli"]')!
    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))
    const detail = await within(row).findByRole('region', { name: 'Event details' })
    await user.click(within(detail).getByRole('button', { name: 'Filter by this actor' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Show only this actor' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove actor Alice Nguyen' })).toBeInTheDocument())
    // The other actor's row is gone; the open one stays open.
    await waitFor(() => expect(document.querySelector('article[data-activity="other"]')).toBeNull())
    expect(screen.getByRole('region', { name: 'Event details' })).toBeInTheDocument()
  })

  it('opens a row\'s details in place, one at a time, and closes them on a second click', async () => {
    const user = userEvent.setup()
    const first = cliActivity()
    first.spec.changes = [{ field: 'spec.rules[0].matches[0].path.value', old: '/', new: '/app' }]
    first.spec.origin = { type: 'audit', id: 'audit-123' }
    const second = makeActivity({ name: 'other', timestamp: minutesAgo(9), actor: 'bob@acme.dev' })
    renderRoot(<Activity.Explorer />, {}, fixtureClient({ activities: [first, second] }))
    await waitForRows()
    const article = (name: string) => document.querySelector<HTMLElement>(`article[data-activity="${name}"]`)!
    const opener = (name: string) => within(article(name)).getByRole('button', { name: /^Show details:/ })
    expect(opener('cli')).toHaveAttribute('aria-expanded', 'false')
    expect(article('cli').querySelector('[data-slot="activity-item-chevron"]')).not.toBeNull()

    await user.click(opener('cli'))
    expect(opener('cli')).toHaveAttribute('aria-expanded', 'true')
    const detail = within(article('cli')).getByRole('region', { name: 'Event details' })
    expect(opener('cli')).toHaveAttribute('aria-controls', detail.id)
    // No sheet: the details sit in the row's own article.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(detail).getByText('Time').nextElementSibling?.textContent).toMatch(/^\d{1,2} \w{3} \d{4}, \d{2}:\d{2}:\d{2} \S.*\(3m ago\)$/)
    expect(within(detail).getByText('Actor').nextElementSibling?.textContent).toBe('Alice Nguyen · alice@acme.dev · User')
    expect(within(detail).getByText('Interface').nextElementSibling?.textContent).toMatch(/^CLI · datumctl/)
    expect(within(detail).getByText('audit-123')).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: 'Copy event ID' })).toBeInTheDocument()
    expect(within(detail).getByRole('rowheader', { name: 'Path' })).toBeInTheDocument()
    expect(within(detail).queryByText('Raw object')).toBeNull()

    // Enter on another row opens it and closes the first.
    opener('other').focus()
    await user.keyboard('{Enter}')
    expect(opener('other')).toHaveAttribute('aria-expanded', 'true')
    expect(opener('cli')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getAllByRole('region', { name: 'Event details' })).toHaveLength(1)

    await user.keyboard(' ')
    expect(opener('other')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: 'Event details' })).toBeNull()
  })

  it('shows the raw object inline only when asked, and opens the sheet when the Explorer is told to', async () => {
    const user = userEvent.setup()
    const client = fixtureClient({ activities: [cliActivity()] })
    const inline = renderRoot(<Activity.Explorer rawObject />, {}, client)
    await waitForRows()
    await user.click(screen.getByRole('button', { name: /^Show details:/ }))
    expect(within(screen.getByRole('region', { name: 'Event details' })).getByText('Raw object')).toBeInTheDocument()
    inline.unmount()

    renderRoot(<Activity.Explorer detail="sheet" />, {}, client)
    await waitForRows()
    const opener = screen.getByRole('button', { name: /^Show details:/ })
    expect(opener).toHaveAttribute('aria-haspopup', 'dialog')
    expect(opener).not.toHaveAttribute('aria-expanded')
    expect(document.querySelector('[data-slot="activity-item-chevron"]')).toBeNull()
    await user.click(opener)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Event details' })).toBeNull()
  })

  it('labels the time range control and switches presets', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.TimeRange />)
    await user.click(screen.getByRole('button', { name: 'Time range: Last 7 days' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Last 24 hours' }))
    expect(await screen.findByRole('button', { name: 'Time range: Last 24 hours' })).toBeInTheDocument()
  })
})

describe('threads', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
  const article = (name: string) => document.querySelector<HTMLElement>(`article[data-activity="${name}"]`)!
  const sentence = (name: string) => article(name).querySelector('p')!

  /** A change by Ben at the CLI, linked to his User as the server writes it. */
  function byBen(name: string, minutes: number, verb: string, resourceName: string, iface = 'cli') {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(minutes),
      actor: 'ben@acme.dev',
      kind: 'Secret',
      resourceName,
      summary: `ben@acme.dev ${verb} Secret ${resourceName}`,
      links: [
        { marker: 'ben@acme.dev', resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: 'u-ben' }, displayName: 'Ben Ortiz' },
        { marker: `Secret ${resourceName}`, resource: { kind: 'Secret', name: resourceName } },
      ],
    })
    a.spec.actor.displayName = 'Ben Ortiz'
    a.spec.interface = { type: iface, client: 'datumctl' }
    a.spec.tenant = { type: 'project', name: 'acme-web' }
    return a
  }

  /** A controller change; the summary opens with the raw actor name. */
  function byController(name: string, minutes: number, resourceName: string) {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(minutes),
      actor: 'gateway-controller',
      changeSource: 'system',
      kind: 'HTTPProxy',
      resourceName,
      summary: `gateway-controller updated HTTPProxy ${resourceName} status to Ready`,
    })
    a.spec.actor.type = 'controller'
    a.spec.interface = { type: 'controller' }
    a.spec.tenant = { type: 'project', name: 'acme-web' }
    return a
  }

  it('gathers consecutive rows by one actor and interface under a header, and leaves single rows alone', async () => {
    const alone = makeActivity({ name: 'alone', timestamp: minutesAgo(1), actor: 'alice@acme.dev', summary: 'alice@acme.dev updated Deployment web' })
    renderRoot(
      <Activity.Feed />,
      {},
      fixtureClient({ activities: [alone, byBen('b1', 3, 'created', 'one'), byBen('b2', 5, 'deleted', 'two'), byController('c1', 8, 'api')] }),
    )
    await waitForRows()
    const threads = document.querySelectorAll<HTMLElement>('[data-slot="activity-thread"]')
    expect(threads).toHaveLength(1)
    const [thread] = threads
    // The actor once, in the header, with the interface as words and as a badge.
    const header = thread!.querySelector<HTMLElement>('[data-slot="activity-thread-header"]')!
    expect(header.querySelector('p')!.textContent).toBe('Ben Ortiz via CLI')
    expect(within(header).getByRole('img', { name: 'via CLI' })).toBeInTheDocument()
    expect(thread!.querySelectorAll('[data-slot="activity-actor-mark"]')).toHaveLength(1)

    // Its rows drop the name (kept for screen readers) and start with a capital.
    expect(within(thread!).getAllByRole('article').map(a => a.getAttribute('data-activity'))).toEqual(['b1', 'b2'])
    expect(sentence('b1').textContent).toBe('Ben Ortiz Created Secret one')
    expect(sentence('b1').querySelector('.sr-only')!.textContent).toBe('Ben Ortiz ')
    expect(sentence('b2').textContent).toBe('Ben Ortiz Deleted Secret two')
    expect(article('b1').querySelector('[data-slot="activity-via"]')).toBeNull()
    expect(article('b1').querySelector('[data-slot="activity-actor-mark"]')).toBeNull()

    // Single rows keep their mark and their whole sentence.
    expect(article('alone').closest('[data-slot="activity-thread"]')).toBeNull()
    expect(sentence('alone').textContent).toBe('alice@acme.dev updated Deployment web')
    expect(article('alone').querySelector('[data-slot="activity-actor-mark"]')).not.toBeNull()
    expect(sentence('c1').textContent).toBe('Datum updated HTTPProxy api status to Ready')
    // Automation wears the same round mark as everyone else.
    expect(article('c1').querySelector('[data-slot="activity-actor-mark"]')).toHaveAttribute('data-kind', 'system')
    expect(article('c1').querySelector('[data-slot="activity-actor-mark"]')!.className).toMatch(/rounded-full/)
  })

  it('breaks a thread when the interface changes, and shows a summary whole when it does not open with the actor', async () => {
    const odd = byBen('b3', 7, 'updated', 'three', 'api')
    odd.spec.summary = 'Secret three was rotated by ben@acme.dev'
    odd.spec.links = [{ marker: 'Secret three', resource: { kind: 'Secret', name: 'three' } }]
    renderRoot(
      <Activity.Feed />,
      {},
      fixtureClient({ activities: [byBen('b1', 3, 'created', 'one'), byBen('b2', 5, 'deleted', 'two', 'api'), odd, byBen('b4', 9, 'updated', 'four', 'api')] }),
    )
    await waitForRows()
    // CLI, then three through the API.
    const threads = [...document.querySelectorAll<HTMLElement>('[data-slot="activity-thread"]')]
    expect(threads.map(t => within(t).getAllByRole('article').map(a => a.getAttribute('data-activity')))).toEqual([['b2', 'b3', 'b4']])
    expect(threads[0]!.querySelector('[data-slot="activity-thread-header"] p')!.textContent).toBe('Ben Ortiz via API')
    expect(article('b1').closest('[data-slot="activity-thread"]')).toBeNull()
    expect(sentence('b3').textContent).toBe('Secret three was rotated by ben@acme.dev')
    expect(sentence('b4').textContent).toBe('Ben Ortiz Updated Secret four')
  })

  it('shows four rows of a long thread, then the rest on request', async () => {
    const user = userEvent.setup()
    const activities = Array.from({ length: 7 }, (_, i) => byBen(`b${i}`, 2 + i * 20, 'updated', `secret-${i}`))
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities }))
    await waitForRows()
    expect(rows()).toHaveLength(4)
    const more = screen.getByRole('button', { name: 'Show 3 more' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await user.click(more)
    expect(rows()).toHaveLength(7)
    await user.click(screen.getByRole('button', { name: 'Show less', expanded: true }))
    expect(rows()).toHaveLength(4)
  })

  it('still folds repeats inside a thread', async () => {
    const user = userEvent.setup()
    // The same resource three times in a few minutes, then another resource.
    const activities = [byController('c1', 2, 'api'), byController('c2', 3, 'api'), byController('c3', 4, 'api'), byController('c4', 6, 'web')]
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities }))
    await waitForRows()
    const thread = document.querySelector<HTMLElement>('[data-slot="activity-thread"]')!
    expect(thread.querySelector('[data-slot="activity-thread-header"] p')!.textContent).toBe('Datum')
    expect(within(thread).getAllByRole('article').map(a => a.getAttribute('data-activity'))).toEqual(['c1', 'c4'])
    expect(sentence('c1').textContent).toMatch(/^Datum Updated HTTPProxy api status to Ready\s*\+2 similar$/)
    await user.click(within(thread).getByRole('button', { name: '+2 similar' }))
    expect(within(thread).getAllByRole('article')).toHaveLength(4)
    expect(sentence('c2').textContent).toBe('Datum Updated HTTPProxy api status to Ready')
  })

  it('names the tenant in a thread header only when the rows span more than one', async () => {
    const one = [byBen('b1', 3, 'created', 'one'), byBen('b2', 5, 'deleted', 'two')]
    const single = renderRoot(<Activity.Feed />, {}, fixtureClient({ activities: one }))
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-thread-header"] p')!.textContent).toBe('Ben Ortiz via CLI')
    single.unmount()

    const elsewhere = [byBen('b3', 7, 'created', 'three'), byBen('b4', 9, 'deleted', 'four')]
    for (const a of elsewhere)
      a.spec.tenant = { type: 'project', name: 'acme-api' }
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities: [...one, ...elsewhere] }))
    await waitForRows()
    // Same actor and interface, but a thread is one tenant's.
    expect([...document.querySelectorAll('[data-slot="activity-thread-header"] p')].map(p => p.textContent)).toEqual([
      'Ben Ortiz via CLI in acme-web',
      'Ben Ortiz via CLI in acme-api',
    ])
  })

  it('can be turned off, and never applies to compact feeds or resource groups', async () => {
    const activities = [byBen('b1', 3, 'created', 'one'), byBen('b2', 5, 'deleted', 'two')]
    const flat = renderRoot(<Activity.Feed threads={false} />, {}, fixtureClient({ activities }))
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-thread"]')).toBeNull()
    expect(sentence('b1').textContent).toBe('Ben Ortiz created Secret one')
    expect(document.querySelector('article[data-activity="b1"] [data-slot="activity-interface-tag"]')).not.toBeNull()
    flat.unmount()

    const compact = renderRoot(<Activity.Feed density="compact" />, {}, fixtureClient({ activities }))
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-thread"]')).toBeNull()
    // Compact rows are unchanged: one truncating line, the time inline, no "via".
    expect(sentence('b1').className).toMatch(/truncate/)
    expect(sentence('b1').textContent).toBe('Ben Ortiz created Secret one')
    compact.unmount()

    renderRoot(<Activity.Feed />, { defaultGroupByResource: true }, fixtureClient({ activities }))
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-thread"]')).toBeNull()
  })

  it('shows the time of day under earlier days and a relative time under Today', async () => {
    const yesterday = new Date(Date.now() - 26 * 3_600_000)
    const old = makeActivity({ name: 'old', timestamp: yesterday.toISOString(), actor: 'bob@acme.dev' })
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities: [byBen('b1', 3.5, 'created', 'one'), old] }))
    await waitForRows()
    expect(within(article('b1')).getByText('3m')).toBeInTheDocument()
    const clock = `${String(yesterday.getHours()).padStart(2, '0')}:${String(yesterday.getMinutes()).padStart(2, '0')}`
    expect(article('old').querySelector('time')!.textContent).toBe(clock)
    // Headers read as headings, not captions.
    expect(screen.getByRole('heading', { name: 'Today' }).className).toMatch(/text-foreground/)
  })

  it('opens the rows a shared link needs, and shows an activity outside the list on its own', async () => {
    const user = userEvent.setup()
    const activities = Array.from({ length: 7 }, (_, i) => byBen(`b${i}`, 2 + i * 20, 'updated', `secret-${i}`))
    const client = fixtureClient({ activities })
    // b6 is behind "Show 3 more".
    const hidden = renderRoot(<Activity.Explorer />, { defaultSelectedName: 'b6' }, client)
    await waitForRows()
    expect(rows()).toHaveLength(7)
    expect(within(article('b6')).getByRole('region', { name: 'Event details' })).toBeInTheDocument()
    hidden.unmount()

    // An activity the filters leave out: found by name and shown above the list.
    const outside = makeActivity({ name: 'outside', timestamp: minutesAgo(30), actor: 'gateway-controller', changeSource: 'system' })
    const filtered = fixtureClient({ activities: [...activities, outside] })
    renderRoot(<Activity.Explorer />, { defaultSelectedName: 'outside', defaultFilters: { changeSource: 'human' } }, filtered)
    await waitForRows()
    const linked = await waitFor(() => {
      const block = document.querySelector<HTMLElement>('[data-slot="activity-linked"]')
      expect(block?.querySelector('[data-slot="activity-inline-detail"]')).toBeTruthy()
      return block!
    })
    expect(document.querySelector('article[data-activity="outside"]')).toBeNull()
    await user.click(within(linked).getByRole('button', { name: /^Show details:/ }))
    expect(document.querySelector('[data-slot="activity-linked"]')).toBeNull()
  })
})

describe('loading states', () => {
  const skeleton = () => document.querySelector<HTMLElement>('[data-slot="activity-skeleton"]')
  const skeletonRows = () => document.querySelectorAll('[data-slot="activity-skeleton-row"]').length
  const body = () => document.querySelector<HTMLElement>('[data-slot="activity-feed-body"]')!
  const pending = () => fixtureClient({ scenario: 'pending' })

  it('holds the space but draws nothing at first, then shows placeholders and says so', async () => {
    renderRoot(<Activity.Feed />, {}, pending())
    expect(skeleton()).toHaveAttribute('data-state', 'pending')
    // Reserved, not drawn: no flash for an answer that comes quickly.
    expect(skeleton()!.querySelector('[aria-hidden]')!.className).toMatch(/\binvisible\b/)
    expect(screen.queryByText('Loading activity')).toBeNull()
    expect(body()).toHaveAttribute('aria-busy', 'true')

    await waitFor(() => expect(skeleton()).toHaveAttribute('data-state', 'visible'))
    expect(skeleton()!.querySelector('[aria-hidden]')!.className).not.toMatch(/\binvisible\b/)
    // Announced politely; the blocks themselves are hidden from assistive tech.
    expect(screen.getByText('Loading activity')).toHaveAttribute('role', 'status')
    expect(within(skeleton()!).getAllByRole('status')).toHaveLength(1)
    const blocks = [...skeleton()!.querySelectorAll('[class*="animate-pulse"]')]
    expect(blocks.length).toBeGreaterThan(8)
    expect(blocks.every(block => block.closest('[aria-hidden]'))).toBe(true)
    // Static under reduced motion.
    expect(blocks.every(block => block.className.includes('motion-reduce:animate-none'))).toBe(true)
  })

  it('never shows placeholders when the answer is quick', async () => {
    renderRoot(<Activity.Feed />)
    const states: (string | null | undefined)[] = []
    const observer = new MutationObserver(() => states.push(skeleton()?.getAttribute('data-state')))
    observer.observe(document.body, { subtree: true, childList: true, attributes: true })
    await waitForRows()
    observer.disconnect()
    expect(states).not.toContain('visible')
  })

  it('shapes the page skeleton like the page: a day header, rows with a mark and a time, one thread', async () => {
    renderRoot(<Activity.Feed />, {}, pending())
    expect(document.querySelectorAll('[data-slot="activity-skeleton-header"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-slot="activity-skeleton-thread"]')).toHaveLength(1)
    // Seven rows and a thread header fill the same space as eight rows.
    expect(skeletonRows()).toBe(7)
    expect(document.querySelectorAll('[data-slot="activity-skeleton-thread"] [data-slot="activity-skeleton-row"]')).toHaveLength(3)
  })

  it('draws as many compact rows as the feed will show, so a card keeps its height', async () => {
    const limited = renderRoot(<Activity.Feed density="compact" limit={7} />, {}, pending())
    expect(skeletonRows()).toBe(7)
    expect(document.querySelector('[data-slot="activity-skeleton-header"]')).toBeNull()
    expect(document.querySelector('[data-slot="activity-skeleton-thread"]')).toBeNull()
    limited.unmount()

    const three = renderRoot(<Activity.Feed density="compact" limit={3} />, {}, pending())
    expect(skeletonRows()).toBe(3)
    three.unmount()

    renderRoot(<Activity.Feed density="compact" />, {}, pending())
    expect(skeletonRows()).toBe(5)
  })

  it('keeps the rows, dimmed and busy, while a new query loads', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { defaultFilters: { changeSource: 'human' } },
      client,
    )
    await waitForRows()
    const before = rows().map(row => row.getAttribute('data-activity'))
    expect(body()).not.toHaveAttribute('aria-busy')
    expect(body()).not.toHaveAttribute('data-stale')

    // The next answer never comes.
    client.scenario = 'pending'
    await user.click(screen.getByRole('button', { name: 'Remove hide system activity' }))
    await waitFor(() => expect(body()).toHaveAttribute('data-stale'))
    expect(body()).toHaveAttribute('aria-busy', 'true')
    expect(body().className).toMatch(/data-\[stale\]:opacity-50/)
    expect(rows().map(row => row.getAttribute('data-activity'))).toEqual(before)
    expect(skeleton()).toBeNull()
    expect(screen.getByRole('progressbar', { name: 'Updating results' })).toBeInTheDocument()
    // The toolbar still works.
    expect(screen.getByRole('searchbox', { name: 'Search activity' })).toBeEnabled()
    expect(filterButton()).toBeEnabled()

    // It arrives: the rows swap and the dimming lifts.
    client.scenario = 'fixtures'
    await user.click(screen.getByRole('button', { name: 'Display options' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Show system activity' }))
    await waitFor(() => expect(body()).not.toHaveAttribute('data-stale'))
    expect(body()).not.toHaveAttribute('aria-busy')
  })

  it('shows placeholders, not "no activity", when a new query follows one that found nothing', async () => {
    const user = userEvent.setup()
    const client = fixtureClient({ scenario: 'empty' })
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { defaultFilters: { changeSource: 'human' } },
      client,
    )
    expect(await screen.findByText('No activity matches these filters')).toBeInTheDocument()
    client.scenario = 'pending'
    await user.click(screen.getByRole('button', { name: 'Remove hide system activity' }))
    await waitFor(() => expect(skeleton()).not.toBeNull())
    expect(screen.queryByText(/^No activity/)).toBeNull()
  })

  it('marks the end of the list busy while the next page loads, without a skeleton', async () => {
    const user = userEvent.setup()
    const client = fixtureClient()
    renderRoot(<Activity.Feed paging="button" />, { pageSize: 5 }, client)
    await waitForRows()
    const count = rows().length
    client.scenario = 'pending'
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    const more = document.querySelector<HTMLElement>('[data-slot="activity-load-more"]')!
    expect(more).toHaveAttribute('aria-busy', 'true')
    expect(within(more).getByRole('button', { name: 'Loading more' })).toBeDisabled()
    expect(rows()).toHaveLength(count)
    expect(skeleton()).toBeNull()
    expect(body()).not.toHaveAttribute('data-stale')
  })

  it('gives the summary line a placeholder of its own', async () => {
    renderRoot(<Activity.Summary />, {}, pending())
    const line = document.querySelector<HTMLElement>('[data-slot="activity-summary"]')!
    expect(line).toHaveAttribute('data-state', 'loading')
    expect(screen.queryByText('Loading latest activity')).toBeNull()
    expect(await screen.findByText('Loading latest activity')).toHaveAttribute('role', 'status')
    expect(line.querySelectorAll('[aria-hidden] [class*="animate-pulse"]')).toHaveLength(2)
  })

  it('holds a row\'s place while a linked activity is looked up', async () => {
    const activities = [makeActivity({ name: 'a', timestamp: new Date(Date.now() - 60_000).toISOString() })]
    const base = fixtureClient({ activities })
    // The list answers; the lookup by name (a query for one activity) never does.
    const client: typeof base = Object.assign(Object.create(base), {
      list: (request: Parameters<typeof base.list>[0], options: Parameters<typeof base.list>[1]) =>
        request.filter?.includes('missing') || request.limit === 1 ? new Promise<never>(() => {}) : base.list(request, options),
    })
    renderRoot(<Activity.Explorer />, { defaultSelectedName: 'missing' }, client)
    await waitForRows()
    const linked = await waitFor(() => {
      const block = document.querySelector<HTMLElement>('[data-slot="activity-linked"]')
      expect(block).not.toBeNull()
      return block!
    })
    expect(within(linked).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
    await waitFor(() => expect(linked.querySelector('[data-slot="activity-skeleton"]')).toHaveAttribute('data-state', 'visible'))
    expect(linked.querySelectorAll('[data-slot="activity-skeleton-row"]')).toHaveLength(1)
  })
})

describe('actor names', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

  function byController(name: string, minutes: number, instance: string) {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(minutes),
      actor: 'compute.datumapis.com/instance-controller',
      changeSource: 'system',
      kind: 'Instance',
      resourceName: instance,
      summary: `Instance ${instance} of workload web in us-east-1 started running`,
      links: [{ marker: 'web', resource: { kind: 'Workload', name: 'web', uid: 'wl-web' } }],
    })
    a.spec.actor.type = 'controller'
    return a
  }

  it('shows a controller as Datum in threads, and its whole instance and workload names in bold', async () => {
    const resolveLink = vi.fn(({ resource }: { resource: { kind: string, name: string } }) => ({ href: `/${resource.kind.toLowerCase()}/${resource.name}` }))
    renderRoot(
      <Activity.Feed />,
      { resolveLink },
      fixtureClient({ activities: [byController('i1', 2, 'web-us-east-1-0'), byController('i2', 30, 'web-us-east-1-1')] }),
    )
    await waitForRows()
    const header = document.querySelector<HTMLElement>('[data-slot="activity-thread-header"]')!
    expect(header.querySelector('p')!.textContent).toBe('Datum')
    expect(document.body.textContent).not.toContain('instance-controller')

    // The instance (the activity's own resource) and the workload (the link) are each one whole link.
    const row = document.querySelector<HTMLElement>('article[data-activity="i1"]')!
    expect(within(row).getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')])).toEqual([
      ['web-us-east-1-0', '/instance/web-us-east-1-0'],
      ['web', '/workload/web'],
    ])
    expect(row.querySelector('p')!.textContent).toBe('Instance web-us-east-1-0 of workload web in us-east-1 started running')
  })

  it('never names the controller by default: Datum in the detail, no actor filter option, no actor filter action', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Explorer />, {}, fixtureClient({ activities: [byController('i1', 2, 'web-us-east-1-0')] }))
    await waitForRows()
    await user.click(screen.getByRole('button', { name: /^Show details:/ }))
    const detail = screen.getByRole('region', { name: 'Event details' })
    expect(within(detail).getByText('Actor').nextElementSibling?.textContent).toBe('Datum · Automatic change')
    expect(within(detail).queryByText('Interface')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain('instance-controller')

    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    await chooseIn(user, filterRows()[0]!, 'Field', 'Actor')
    const list = await openValues(user, filterRows()[0]!)
    expect(within(list).queryByRole('option', { name: /instance-controller|Datum/ })).not.toBeInTheDocument()
  })

  it('with system details, keeps the full name in the details and as the filter value, under the short label', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    renderRoot(<Activity.Explorer />, { onFiltersChange, showSystemDetails: true }, fixtureClient({ activities: [byController('i1', 2, 'web-us-east-1-0')] }))
    await waitForRows()
    await user.click(screen.getByRole('button', { name: /^Show details:/ }))
    const detail = screen.getByRole('region', { name: 'Event details' })
    expect(within(detail).getByText('Actor').nextElementSibling?.textContent).toBe('instance-controller · compute.datumapis.com/instance-controller · System')

    await user.click(filterButton())
    await waitFor(() => expect(filterRows()).toHaveLength(1))
    await chooseIn(user, filterRows()[0]!, 'Field', 'Actor')
    const list = await openValues(user, filterRows()[0]!)
    const option = await within(list).findByRole('option', { name: /instance-controller/ })
    expect(option.textContent).toBe('instance-controllercompute.datumapis.com/instance-controller1')
    await user.click(option)
    expect(onFiltersChange).toHaveBeenLastCalledWith({ actors: ['compute.datumapis.com/instance-controller'] })
    await user.keyboard('{Escape}{Escape}')
    expect(await screen.findByRole('button', { name: 'Remove actor instance-controller' })).toBeInTheDocument()
  })
})

describe('current user', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
  const article = (name: string) => document.querySelector<HTMLElement>(`article[data-activity="${name}"]`)!
  const sentence = (name: string) => article(name).querySelector('p')!
  const opener = (name: string) => within(article(name)).getByRole('button', { name: /^Show details:/ })

  const ALICE_UID = '349000000000000001'
  const viewer = { uid: ALICE_UID, email: 'alice@example.com' }
  const userLink = (email: string, uid: string, displayName: string) => ({
    marker: email,
    resource: { apiGroup: 'iam.miloapis.com', kind: 'User', name: uid },
    displayName,
  })
  const aliceLink = userLink('alice@example.com', ALICE_UID, 'Alice Nguyen')

  /** A change by Alice, linked to her User as the server writes it. */
  function byAlice(name: string, minutes: number, verb: string, resourceName: string, iface = 'cli') {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(minutes),
      kind: 'Secret',
      resourceName,
      summary: `alice@example.com ${verb} Secret ${resourceName}`,
      links: [aliceLink, { marker: `Secret ${resourceName}`, resource: { kind: 'Secret', name: resourceName } }],
    })
    a.spec.actor = { type: 'user', uid: ALICE_UID, name: 'alice@example.com', email: 'alice@example.com', displayName: 'Alice Nguyen' }
    a.spec.interface = { type: iface }
    return a
  }

  /** Someone else's change that mentions Alice. */
  function invitesAlice(name: string, minutes: number) {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(minutes),
      actor: 'bob@example.com',
      summary: 'bob@example.com invited alice@example.com to project p',
      links: [userLink('bob@example.com', '349000000000000002', 'Bob Marsh'), aliceLink],
    })
    a.spec.actor = { type: 'user', uid: '349000000000000002', name: 'bob@example.com', email: 'bob@example.com', displayName: 'Bob Marsh' }
    return a
  }

  const feedActivities = () => [
    invitesAlice('invite', 1),
    byAlice('a1', 3, 'created', 'one'),
    byAlice('a2', 5, 'deleted', 'two'),
    byAlice('a3', 8, 'updated', 'three', 'console'),
  ]

  it('says "You" for the viewer\'s own rows and thread header, and "you" where someone else mentions them', async () => {
    renderRoot(<Activity.Explorer />, { currentUser: viewer }, fixtureClient({ activities: feedActivities() }))
    await waitForRows()

    // A thread of her own: "You" once in the header, and for screen readers on each row.
    const header = document.querySelector<HTMLElement>('[data-slot="activity-thread-header"]')!
    expect(header.querySelector('p')!.textContent).toBe('You via CLI')
    expect(within(header).getByText('You')).toHaveAttribute('title', 'Alice Nguyen · alice@example.com')
    expect(sentence('a1').textContent).toBe('You Created Secret one')
    expect(sentence('a1').querySelector('.sr-only')!.textContent).toBe('You ')

    // A row on its own: the sentence opens with "You"; who that is stays on the span.
    expect(sentence('a3').textContent).toBe('You updated Secret three')
    const you = within(sentence('a3')).getByText('You')
    expect(you).toHaveAttribute('title', 'Alice Nguyen · alice@example.com')
    expect(you.parentElement).toHaveAttribute('data-marker', 'alice@example.com')
    expect(opener('a3')).toHaveAccessibleName('Show details: You updated Secret three')

    // Mentioned by someone else: lower case, mid-sentence; the other person keeps their name.
    expect(sentence('invite').textContent).toBe('Bob Marsh invited you to project p')
    expect(within(sentence('invite')).getByText('you')).toHaveAttribute('title', 'Alice Nguyen · alice@example.com')
    expect(within(sentence('invite')).getByText('Bob Marsh')).toHaveAttribute('title', 'bob@example.com')
  })

  it('keeps the name in the avatar\'s initials and tooltip', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Feed />, { currentUser: viewer }, fixtureClient({ activities: [byAlice('a3', 8, 'updated', 'three', 'console')] }))
    await waitForRows()
    const mark = article('a3').querySelector<HTMLElement>('[data-slot="activity-actor-mark"]')!
    expect(mark.textContent).toBe('AN')
    await user.hover(mark)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Alice Nguyen · alice@example.com')
  })

  it('keeps the full name in the details, with a quiet "(you)" after it', async () => {
    const user = userEvent.setup()
    const client = fixtureClient({ activities: feedActivities() })
    const inline = renderRoot(<Activity.Explorer />, { currentUser: viewer }, client)
    await waitForRows()
    await user.click(opener('a3'))
    const detail = within(article('a3')).getByRole('region', { name: 'Event details' })
    expect(within(detail).getByText('Actor').nextElementSibling?.textContent).toBe('Alice Nguyen (you) · alice@example.com · User')
    expect(detail.querySelector('[data-slot="activity-detail-actor"]')!.textContent).toBe('Alice Nguyen')
    // Someone else's change: no "(you)", though the sentence mentions her.
    await user.click(opener('invite'))
    expect(within(screen.getByRole('region', { name: 'Event details' })).getByText('Actor').nextElementSibling?.textContent).toBe('Bob Marsh · bob@example.com · User')
    inline.unmount()

    renderRoot(
      <>
        <Activity.Feed />
        <Activity.Detail />
      </>,
      { currentUser: viewer },
      client,
    )
    await waitForRows()
    await user.click(opener('a3'))
    const dialog = await screen.findByRole('dialog')
    // The sentence reads as the row did; the byline and the Actor field say who.
    expect(dialog).toHaveAccessibleName('You updated Secret three')
    expect(dialog.querySelector('[data-slot="activity-detail-byline"]')!.textContent).toMatch(/^ANAlice Nguyen \(you\)·/)
    expect(within(dialog).getByText('Alice Nguyen', { selector: '[data-slot="activity-detail-actor"]' })).toBeInTheDocument()
    expect(within(dialog).getByText('Actor').nextElementSibling?.textContent).toBe('Alice Nguyen (you)alice@example.com · User')
    expect(dialog.querySelectorAll('[data-slot="activity-detail-you"]')).toHaveLength(2)
  })

  it('summarises the viewer\'s latest change as "Updated by you"', async () => {
    const latest = [byAlice('a3', 3, 'updated', 'three', 'console')]
    const own = renderRoot(<Activity.Summary />, { currentUser: viewer }, fixtureClient({ activities: latest }))
    expect(await screen.findByText(/Updated by/)).toHaveTextContent('Updated by you · 3m ago')
    own.unmount()
    renderRoot(<Activity.Summary />, { currentUser: { email: 'bob@example.com' } }, fixtureClient({ activities: latest }))
    expect(await screen.findByText(/Updated by/)).toHaveTextContent('Updated by Alice Nguyen · 3m ago')
  })

  it('keeps the name in a compact row\'s hover text and in the filter menu', async () => {
    const user = userEvent.setup()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed density="compact" />
        <Activity.Detail />
      </>,
      { currentUser: viewer },
      fixtureClient({ activities: [byAlice('a3', 8, 'updated', 'three', 'console')] }),
    )
    await waitForRows()
    expect(sentence('a3').textContent).toBe('You updated Secret three')
    expect(opener('a3')).toHaveAttribute('title', 'Alice Nguyen updated Secret three')
    await user.click(within(article('a3')).getByRole('button', { name: 'Filter by this activity' }))
    expect(await screen.findByText('Actor: Alice Nguyen')).toBeInTheDocument()
  })

  it('never says "You" for a service account or automation that shares the viewer\'s name', async () => {
    const bot = makeActivity({ name: 'bot', timestamp: minutesAgo(2), actor: 'alice@example.com', changeSource: 'system', summary: 'alice@example.com updated Deployment web' })
    bot.spec.actor = { type: 'serviceaccount', uid: ALICE_UID, name: 'alice@example.com' }
    renderRoot(<Activity.Feed />, { currentUser: { ...viewer, username: 'alice@example.com' } }, fixtureClient({ activities: [bot] }))
    await waitForRows()
    expect(sentence('bot').textContent).toBe('alice updated Deployment web')
  })

  it('renders the same markup without the prop as for a viewer who is nobody in the feed', async () => {
    // Ids differ from one render to the next; nothing else may.
    const markup = (html: string) => html.replace(/\b(id|for|aria-[a-z]+)="[^"]*"/g, '$1')
    const client = fixtureClient({ activities: createActivityFixtures(Date.now()) })
    const plain = renderRoot(<Activity.Explorer />, {}, client)
    await waitForRows()
    const before = markup(plain.container.innerHTML)
    expect(before).not.toMatch(/\bYou\b|\(you\)/)
    plain.unmount()

    const other = renderRoot(<Activity.Explorer />, { currentUser: { uid: 'nobody', username: 'nobody@example.com', email: 'nobody@example.com' } }, client)
    await waitForRows()
    expect(markup(other.container.innerHTML)).toBe(before)
  })
})

describe('second review', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
  const CONTROLLER = 'compute.datumapis.com/instance-controller'

  function restarted(name = 'r1') {
    const a = makeActivity({
      name,
      timestamp: minutesAgo(2),
      actor: CONTROLLER,
      changeSource: 'system',
      kind: 'Instance',
      resourceName: 'web-0',
      summary: `${CONTROLLER} restarted Instance web-0`,
    })
    a.spec.actor.type = 'controller'
    return a
  }

  it.each([
    [false, 'Datum'],
    [true, 'instance-controller'],
  ])('names automation as the row does in accessible names, titles and tooltips (showSystemDetails: %s)', async (showSystemDetails, lead) => {
    const user = userEvent.setup()
    renderRoot(
      <>
        <Activity.Summary />
        <Activity.Feed density="compact" />
        <Activity.Detail />
      </>,
      { showSystemDetails },
      fixtureClient({ activities: [restarted()] }),
    )
    await waitForRows()
    const sentence = `${lead} restarted Instance web-0`
    const open = within(rows()[0]!).getByRole('button', { name: /^Show details:/ })
    expect(open).toHaveAccessibleName(`Show details: ${sentence}`)
    expect(open).toHaveAttribute('title', sentence)

    await user.hover(document.querySelector<HTMLElement>('[data-slot="activity-summary"]')!)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(sentence)
    await user.unhover(document.querySelector<HTMLElement>('[data-slot="activity-summary"]')!)

    await user.click(open)
    expect(await screen.findByRole('dialog', { name: sentence })).toBeInTheDocument()
    if (!showSystemDetails)
      expect(document.body.innerHTML).not.toContain(CONTROLLER)
  })

  it('loads an avatar only from an https: URL', async () => {
    const withAvatar = (name: string, avatarUrl: string) => {
      const a = makeActivity({ name, timestamp: minutesAgo(2), actor: `${name}@acme.dev` })
      a.spec.actor.avatarUrl = avatarUrl
      return a
    }
    const activities = [
      withAvatar('secure', 'https://cdn.example.com/a.png'),
      withAvatar('plain', 'http://cdn.example.com/b.png'),
      withAvatar('relative', '/api/avatar/c.png'),
      withAvatar('script', 'javascript:alert(1)'),
    ]
    // Radix loads the image off-screen first; watch which sources it tries.
    const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
    renderRoot(<Activity.Feed threads={false} />, {}, fixtureClient({ activities }))
    await waitForRows()
    await waitFor(() => expect(src).toHaveBeenCalledWith('https://cdn.example.com/a.png'))
    expect(src.mock.calls.map(([value]) => value)).toEqual(expect.not.arrayContaining([
      'http://cdn.example.com/b.png',
      '/api/avatar/c.png',
      'javascript:alert(1)',
    ]))
  })

  it('keeps Root out of size containment; the Toolbar and the Feed are the containers', async () => {
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
    )
    await waitForRows()
    expect(document.querySelector('[data-slot="activity-root"]')!.className).not.toMatch(/@container/)
    expect(document.querySelector('[data-slot="activity-toolbar"]')).toHaveClass('@container/activity')
    expect(document.querySelector('[data-slot="activity-feed"]')).toHaveClass('@container/activity')
    // Narrow first: the search takes its own line until the toolbar is wide enough.
    expect(document.querySelector('[data-slot="activity-search"]')).toHaveClass('flex-[1_1_100%]', '@lg/activity:flex-[1_1_14rem]')
  })

  it('lays a row out narrow first: the time under the sentence, the chevron only when wide', async () => {
    const a = makeActivity({ name: 'a', timestamp: minutesAgo(3) })
    renderRoot(<Activity.Feed detail="inline" />, {}, fixtureClient({ activities: [a] }))
    await waitForRows()
    const item = rows()[0]!.querySelector<HTMLElement>('[data-slot="activity-item"]')!
    const body = item.querySelector('p')!.parentElement!
    expect(body).toHaveClass('flex-col', '@lg/activity:flex-row')
    expect(item.querySelector('[data-slot="activity-item-chevron"]')).toHaveClass('hidden', '@lg/activity:block')
  })

  it('takes the closing inline detail out of reach at once, then unmounts it', async () => {
    const user = userEvent.setup()
    const a = makeActivity({ name: 'a', timestamp: minutesAgo(3) })
    renderRoot(<Activity.Feed detail="inline" />, {}, fixtureClient({ activities: [a] }))
    await waitForRows()
    const open = within(rows()[0]!).getByRole('button', { name: /^Show details:/ })
    await user.click(open)
    const detail = screen.getByRole('region', { name: 'Event details' })
    const motionWrapper = detail.closest<HTMLElement>('[data-slot="activity-inline-detail-motion"]')!
    expect(detail.id).not.toBe('')
    expect(motionWrapper).not.toHaveAttribute('inert')

    // Synchronously, before the exit animation has had a frame.
    fireEvent.click(open)
    expect(motionWrapper.isConnected).toBe(true)
    expect(motionWrapper).toHaveAttribute('inert')
    expect(motionWrapper).toHaveAttribute('aria-hidden', 'true')
    expect(detail).not.toHaveAttribute('id')
    expect(open).not.toHaveAttribute('aria-controls')
    await waitFor(() => expect(motionWrapper.isConnected).toBe(false))
  })

  it('moves focus to the next chip, then to the Filter button, when chips are removed', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Toolbar />, { defaultFilters: { kinds: ['Secret', 'HTTPProxy'] } })
    await user.click(screen.getByRole('button', { name: 'Remove resource type Secret' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove resource type HTTPProxy' })).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Remove resource type HTTPProxy' }))
    await waitFor(() => expect(filterButton()).toHaveFocus())
  })

  it('moves focus to the Filter button after "Clear filters"', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.Toolbar />, { defaultFilters: { changeSource: 'human', kinds: ['Secret'] } })
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(document.querySelector('[data-slot="activity-active-filters"]')).toBeNull())
    expect(filterButton()).toHaveFocus()
  })

  it('moves focus to a neighbour when the focused Live switch goes away', async () => {
    const client = fixtureClient()
    let refuse!: () => void
    const refused = new Promise<void>((resolve) => {
      refuse = resolve
    })
    client.watch = async function* () {
      await refused
      throw new ActivityApiError(403, 'cannot watch resource "activities"')
    }
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
      { defaultLive: true },
      client,
    )
    await waitForRows()
    const toggle = await screen.findByRole('button', { name: /^(Live|Connecting)/ })
    act(() => toggle.focus())
    await act(async () => refuse())
    await waitFor(() => expect(toggle.isConnected).toBe(false))
    expect(document.activeElement).not.toBe(document.body)
    expect(screen.getByRole('button', { name: /^Time range:/ })).toHaveFocus()
  })
})
