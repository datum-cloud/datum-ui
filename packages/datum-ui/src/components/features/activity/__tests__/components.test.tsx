/// <reference types="@testing-library/jest-dom/vitest" />
import type { ReactNode } from 'react'
import type { ActivityRootProps } from '../components/types'
import type { ActivityFixtureClient } from '../fixtures'
import type { Activity as ActivityRecord } from '../types'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Activity } from '../activity'
import { createActivityFixtureClient, createActivityFixtures, nextLiveActivityFixture } from '../fixtures'
import { useActivityUrlState } from '../hooks/use-activity-url-state'
import { STAFF_DISCLOSURE } from '../utils/actor-kind'
import { leakyStaffActivity, makeActivity } from './helpers'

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

afterEach(() => {
  vi.restoreAllMocks()
})

describe('activity feed', () => {
  it('shows skeletons, then rows in day sections with actor names', async () => {
    renderRoot(<Activity.Feed />)
    expect(screen.getByRole('status', { name: 'Loading activity' })).toBeInTheDocument()
    await waitForRows()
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
  it('hides system activity by default, behind a removable chip that the Filter menu can restore', async () => {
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

    await user.click(screen.getByRole('button', { name: 'Filter' }))
    await user.click(await screen.findByRole('button', { name: 'Hide system activity', pressed: false }))
    await waitFor(() => expect(systemRows()).toBe(0))
    expect(screen.getByRole('button', { name: 'Remove hide system activity' })).toBeInTheDocument()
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

  it('narrows to one resource type from the facet popover and shows a removable chip', async () => {
    const user = userEvent.setup()
    renderRoot(
      <>
        <Activity.Toolbar />
        <Activity.Feed />
      </>,
    )
    await waitForRows()
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    await user.click(await screen.findByRole('button', { name: /Resource type/ }))
    await user.click(await screen.findByRole('checkbox', { name: 'Secret' }))
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(rows().length).toBeGreaterThan(0)
      for (const row of rows())
        expect(row.textContent).toMatch(/Secret/)
    })
    const remove = screen.getByRole('button', { name: 'Remove resource type Secret' })
    await user.click(remove)
    await waitFor(() => expect(rows().some(row => !/Secret/.test(row.textContent ?? ''))).toBe(true))
  })

  it('applies "Only this" from the row menu', async () => {
    const user = userEvent.setup()
    renderRoot(
      <>
        <Activity.Filters />
        <Activity.ActiveFilters />
        <Activity.Feed />
      </>,
    )
    await waitForRows()
    await user.click(screen.getAllByRole('button', { name: 'Filter by this activity' })[0]!)
    await user.click((await screen.findAllByRole('menuitem', { name: 'Only this' }))[0]!)
    expect(await screen.findByRole('button', { name: /^Remove actor / })).toBeInTheDocument()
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

  it('shows Datum staff as Datum Support with a disclosure', async () => {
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
    const staff = client.activities.find(a => a.spec.actor.type === 'staff')!
    const row = document.querySelector<HTMLElement>(`article[data-activity="${staff.metadata.name}"]`)!
    expect(row.querySelector('[data-kind="staff"]')).not.toBeNull()
    expect(within(row).getByText(/Staff access/)).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Datum Support', { selector: '[data-slot="activity-detail-actor"]' })).toBeInTheDocument()
    expect(within(dialog).getByText(STAFF_DISCLOSURE)).toBeInTheDocument()
    expect(within(dialog).getByText(/Datum staff/)).toBeInTheDocument()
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
  it('include a staff actor and a change with field changes', () => {
    const items = createActivityFixtures()
    expect(items.some(a => a.spec.actor.type === 'staff')).toBe(true)
    expect(items.some(a => (a.spec.changes?.length ?? 0) > 0)).toBe(true)
  })
})

describe('review regressions', () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

  it('never shows a staff identity: rows, detail, filters and row menu', async () => {
    const user = userEvent.setup()
    const leak = leakyStaffActivity('leak')
    leak.metadata.creationTimestamp = minutesAgo(1)
    const other = makeActivity({ name: 'other', timestamp: minutesAgo(2), actor: 'alice@acme.dev' })
    const client = fixtureClient({ activities: [leak, other] })
    const { container } = renderRoot(
      <>
        <Activity.Filters />
        <Activity.Feed />
        <Activity.Detail />
      </>,
      {},
      client,
    )
    await waitForRows()
    const row = document.querySelector<HTMLElement>('article[data-activity="leak"]')!
    expect(row.textContent).toContain('Datum Support updated')
    expect(container.innerHTML).not.toMatch(/jane/i)

    // Row menu: no actor target for a staff identity.
    await user.click(within(row).getByRole('button', { name: 'Filter by this activity' }))
    expect(screen.queryByText(/^Actor:/)).toBeNull()
    await user.keyboard('{Escape}')

    // Actor facet: the identity is not an option.
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    await user.click(await screen.findByRole('button', { name: /^Actor/ }))
    await screen.findByRole('checkbox', { name: /alice/i })
    expect(screen.queryByRole('checkbox', { name: /jane/i })).toBeNull()
    await user.keyboard('{Escape}')

    await user.click(within(row).getByRole('button', { name: /^Show details:/ }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.innerHTML).not.toMatch(/jane/i)
    // No way to filter by the staff identity; the resource menu is still there.
    expect(within(dialog).queryByRole('button', { name: 'Filter by this actor' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Filter by this resource' })).toBeInTheDocument()
  })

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
    expect(await screen.findByText(/via constructor/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Remove actor constructor/ })).toBeInTheDocument()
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

  it('renders a row as one sentence with a compact time and a quiet "via"', async () => {
    const consoleRow = makeActivity({ name: 'console', timestamp: minutesAgo(125) })
    consoleRow.spec.interface = { type: 'console' }
    renderRoot(<Activity.Feed />, {}, fixtureClient({ activities: [cliActivity(), consoleRow] }))
    await waitForRows()
    const row = document.querySelector<HTMLElement>('article[data-activity="cli"]')!
    expect(row.querySelector('p')!.textContent).toBe('Alice Nguyen updated HTTPProxy api')
    expect(within(row).getByText('3m')).toBeInTheDocument()
    expect(within(row).getByText('via CLI')).toBeInTheDocument()
    // No second line of metadata, no badges.
    expect(row.textContent).not.toMatch(/ns\/default|System|Human/)

    const other = document.querySelector<HTMLElement>('article[data-activity="console"]')!
    expect(within(other).getByText('2h')).toBeInTheDocument()
    expect(other.querySelector('[data-slot="activity-via"]')).toBeNull()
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
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Filter by this actor' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Show only this actor' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove actor Alice Nguyen', hidden: true })).toBeInTheDocument())
  })

  it('labels the time range control and switches presets', async () => {
    const user = userEvent.setup()
    renderRoot(<Activity.TimeRange />)
    await user.click(screen.getByRole('button', { name: 'Time range: Last 7 days' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Last 24 hours' }))
    expect(await screen.findByRole('button', { name: 'Time range: Last 24 hours' })).toBeInTheDocument()
  })
})
