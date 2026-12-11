import type { EventsClient } from '../sources/events/types'
/// <reference types="@testing-library/jest-dom/vitest" />
import type { LogEntry } from '../types'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ActivityApiError } from '../../activity/client/errors'
import { createAuditLogsFixtureClient } from '../fixtures/audit-logs'
import { createEventsFixtureClient, nextLiveEventFixture } from '../fixtures/events'
import { Logs } from '../logs'
import { AuditLogs, Events } from '../sources'

const project = { type: 'project', projectId: 'acme-web' } as const

function rows() {
  return screen.getAllByRole('row').slice(1)
}

describe('events.Explorer', () => {
  it('lists events with their type, reason, object and source, and labels the explorer for events', async () => {
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<div style={{ height: 600 }}><Events.Explorer client={client} scope={project} /></div>)

    await screen.findAllByText(/Back-off restarting/)
    expect(screen.getByPlaceholderText('Search events...')).toBeInTheDocument()
    for (const header of ['Time', 'Type', 'Reason', 'Object', 'Message', 'Count', 'Source'])
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument()
    const first = rows()[0]!
    expect(within(first).getByText(/Warning|Normal/)).toBeInTheDocument()
    expect(screen.getAllByText('×14').length).toBeGreaterThan(0)
    expect(document.querySelector('[data-slot="logs-timeline"]')).toBeNull()
    expect(client.requests[0]).toMatchObject({ startTime: 'now-24h', endTime: 'now', fieldSelector: undefined })
  })

  it('sends a single filter value as a field selector, and filters several in the browser', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<Events.Explorer client={client} scope={project} />)
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Warning' })).toBeInTheDocument())

    await user.click(screen.getByRole('checkbox', { name: 'Warning' }))
    await waitFor(() => expect(client.requests.at(-1)?.fieldSelector).toBe('type=Warning'))
    await waitFor(() => expect(rows().every(row => within(row).queryByText('Normal') === null)).toBe(true))

    await user.click(screen.getByRole('checkbox', { name: 'Normal' }))
    await waitFor(() => expect(client.requests.at(-1)?.fieldSelector).toBeUndefined())
    await waitFor(() => expect(rows().some(row => within(row).queryByText('Normal'))).toBe(true))
  })

  it('opens an event\'s detail with its involved object, linked through resolveLink', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    const resolveLink = vi.fn(ref => (ref.kind === 'Pod' ? `/pods/${ref.name}` : 'javascript:alert(1)'))
    render(<Events.Explorer client={client} scope={project} resolveLink={resolveLink} />)
    await screen.findAllByText(/Back-off restarting/)

    const backOff = screen.getAllByRole('row').find(row => within(row).queryByText('BackOff'))!
    await user.click(within(backOff).getByText(/Back-off restarting/))
    const panel = await screen.findByRole('complementary', { name: 'Event details' })
    expect(within(panel).getByRole('heading', { name: 'BackOff' })).toBeInTheDocument()
    expect(within(panel).getByText('Involved object')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'api-5d8b7c-q9wfx' })).toHaveAttribute('href', '/pods/api-5d8b7c-q9wfx')
    expect(within(panel).queryByText('Raw object')).toBeNull()

    // An unsafe href renders as text.
    const programmed = screen.getAllByRole('row').find(row => within(row).queryByText('Programmed'))!
    expect(within(programmed).queryByRole('link')).toBeNull()
    expect(within(programmed).getByText('api-gateway')).toBeInTheDocument()
  })

  it('a link in a row does not also select the row', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    const onSelectedIdChange = vi.fn()
    render(<Events.Explorer client={client} scope={project} resolveLink={ref => `/r/${ref.name}`} onSelectedIdChange={onSelectedIdChange} />)
    await waitFor(() => expect(screen.getAllByRole('link').length).toBeGreaterThan(0))
    const link = screen.getAllByRole('link')[0]!
    link.addEventListener('click', e => e.preventDefault())
    await user.click(link)
    expect(onSelectedIdChange).not.toHaveBeenCalled()
  })

  it('shows the raw object, collapsed, when asked', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<Events.Explorer client={client} scope={project} rawObject />)
    await screen.findAllByText(/Back-off restarting/)
    await user.click(rows()[0]!)
    const panel = await screen.findByRole('complementary', { name: 'Event details' })
    const show = within(panel).getByRole('button', { name: 'Show' })
    expect(show).toHaveAttribute('aria-expanded', 'false')
    expect(panel.querySelector('[data-slot="logs-raw-json"]')).toBeNull()
    await user.click(show)
    expect(panel.querySelector('[data-slot="logs-raw-json"]')).toHaveTextContent('"apiVersion": "events.k8s.io/v1"')
  })

  it('pages with Load more and says when it reaches the end', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<Events.Explorer client={client} scope={project} pageSize={10} />)
    await waitFor(() => expect(rows()).toHaveLength(10))
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(rows()).toHaveLength(20))
    expect(client.requests.at(-1)?.continue).toBe('offset:10')
    while (screen.queryByRole('button', { name: 'Load more' }))
      await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('End of events')).toBeInTheDocument()
  })

  it('shows the empty state, and a permission error in words', async () => {
    const empty = render(<Events.Explorer client={createEventsFixtureClient({ latencyMs: 0, scenario: 'empty' })} scope={project} />)
    expect(await screen.findByText('No events in this time range')).toBeInTheDocument()
    empty.unmount()

    render(<Events.Explorer client={createEventsFixtureClient({ latencyMs: 0, scenario: 'forbidden' })} scope={project} />)
    expect(await screen.findByText('Couldn\'t load events')).toBeInTheDocument()
    expect(screen.getByText('You don\'t have permission to view events here.')).toBeInTheDocument()
  })

  it('streams new events in while Live is on', async () => {
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<Events.Explorer client={client} scope={project} defaultLive />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('data-status', 'live'))
    // Only a window of rows is rendered, so count the table's rows.
    const before = Number(screen.getByRole('table').getAttribute('aria-rowcount'))
    const live = nextLiveEventFixture()
    live.note = 'A brand new event from the stream'
    act(() => client.emit(live))
    expect(await screen.findByText('A brand new event from the stream')).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', String(before + 1))
    expect(rows()[0]).toHaveTextContent('A brand new event from the stream')
  })

  it('drops streamed events the filters exclude', async () => {
    const user = userEvent.setup()
    const client = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    render(<Events.Explorer client={client} scope={project} defaultLive defaultFilters={{ type: ['Warning'] }} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('data-status', 'live'))
    const normal = { ...nextLiveEventFixture(), type: 'Normal', note: 'Streamed but Normal' }
    act(() => client.emit(normal))
    await user.click(screen.getByRole('button', { name: 'Live' }))
    expect(screen.queryByText('Streamed but Normal')).toBeNull()
  })

  it('hides Live without a watch, for a closed range, and once the server refuses the stream', async () => {
    const noWatch = render(<Events.Explorer client={createEventsFixtureClient({ latencyMs: 0, noWatch: true })} scope={project} />)
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Live' })).toBeNull()
    noWatch.unmount()

    const closed = render(<Events.Explorer client={createEventsFixtureClient({ latencyMs: 0 })} scope={project} defaultTimeRange={{ from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' }} />)
    expect(screen.queryByRole('button', { name: 'Live' })).toBeNull()
    closed.unmount()

    const base = createEventsFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    const refusing: EventsClient = {
      ...base,
      list: base.list,
      async* watch() {
        throw new ActivityApiError(403, 'cannot watch events')
      },
    }
    render(<Events.Explorer client={refusing} scope={project} defaultLive />)
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Live|Connecting/ })).toBeNull())
  })
})

describe('auditLogs.Explorer', () => {
  it('lists audit events with status, verb, resource and user, with no Live toggle', async () => {
    const client = createAuditLogsFixtureClient({ latencyMs: 0 })
    render(<AuditLogs.Explorer client={client} scope={{ type: 'platform' }} />)
    await screen.findAllByText('monitoring/prometheus')
    for (const header of ['Time', 'Status', 'Verb', 'Resource', 'Namespace', 'User', 'Client'])
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument()
    expect(screen.getAllByText('monitoring/prometheus')[0]!.closest('[data-actor-kind]')).toHaveAttribute('data-actor-kind', 'serviceaccount')
    expect(screen.getAllByText('Service account:', { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('404').length).toBeGreaterThan(0)
    expect(screen.getAllByText('kubectl v1.31.2').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Live' })).toBeNull()
  })

  it('filters on the server with escaped CEL', async () => {
    const user = userEvent.setup()
    const client = createAuditLogsFixtureClient({ latencyMs: 0 })
    render(<AuditLogs.Explorer client={client} scope={{ type: 'platform' }} />)
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '5xx' })).toBeInTheDocument())
    await user.click(screen.getByRole('checkbox', { name: '5xx' }))
    await waitFor(() => expect(client.requests.at(-1)?.filter).toBe('(responseStatus.code >= 500 && responseStatus.code < 600)'))
    await waitFor(() => expect(rows().every(row => within(row).queryByText('500'))).toBe(true))

    await user.type(screen.getByPlaceholderText(/Search name/), 'it\'s')
    await waitFor(() => expect(client.requests.at(-1)?.filter).toContain('objectRef.name.contains(\'it\\\'s\')'))
  })

  it('opens the detail with request metadata and collapsed request / response objects', async () => {
    const user = userEvent.setup()
    const client = createAuditLogsFixtureClient({ latencyMs: 0 })
    render(<AuditLogs.Explorer client={client} scope={{ type: 'platform' }} />)
    await screen.findAllByText('httpproxies')
    const create = screen.getAllByRole('row').find(row => within(row).queryByText('httpproxies') && within(row).queryByText('create'))!
    await user.click(create)
    const panel = await screen.findByRole('complementary', { name: 'Audit event details' })
    expect(within(panel).getByRole('heading', { name: 'create httpproxies/api-gateway' })).toBeInTheDocument()
    expect(within(panel).getAllByText('203.0.113.24').length).toBeGreaterThan(0)
    expect(within(panel).getByText('Source IPs')).toBeInTheDocument()
    expect(within(panel).getByText('Request object')).toBeInTheDocument()
    expect(within(panel).getByText('Response object')).toBeInTheDocument()
    const toggles = within(panel).getAllByRole('button', { name: 'Show' })
    expect(toggles.every(button => button.getAttribute('aria-expanded') === 'false')).toBe(true)
    expect(panel.querySelector('[data-slot="logs-raw-json"]')).toBeNull()
    await user.click(toggles[0]!)
    expect(panel.querySelector('[data-slot="logs-raw-json"]')).toHaveTextContent('api.acme.dev')
  })

  it('refuses a CEL filter that could break out, and applies a good one', async () => {
    const user = userEvent.setup()
    const client = createAuditLogsFixtureClient({ latencyMs: 0 })
    render(<AuditLogs.Explorer client={client} scope={{ type: 'platform' }} celFilter extra="verb != 'watch'" />)
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    await user.click(screen.getByRole('button', { name: 'CEL filter' }))
    const box = screen.getByRole('textbox', { name: 'CEL filter' })
    await user.click(box)
    await user.paste('true) || (true')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByRole('alert')).toHaveTextContent('unclosed bracket')
    expect(box).toHaveAttribute('aria-invalid', 'true')

    await user.clear(box)
    await user.paste('verb == \'delete\'')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(client.requests.at(-1)?.filter).toBe('(verb != \'watch\') && (verb == \'delete\')'))
    expect(screen.getByRole('button', { name: 'CEL filter (applied)' })).toBeInTheDocument()
  })

  it('shows the server\'s error and an empty state', async () => {
    const base = createAuditLogsFixtureClient({ latencyMs: 0 })
    const rejecting = {
      ...base,
      list: async () => {
        throw new ActivityApiError(422, 'spec.filter: field \'foo\' is not available for filtering')
      },
    }
    const failing = render(<AuditLogs.Explorer client={rejecting} scope={{ type: 'platform' }} />)
    expect(await screen.findByText('Couldn\'t load audit logs')).toBeInTheDocument()
    expect(screen.getByText(/is not available for filtering/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    failing.unmount()

    render(<AuditLogs.Explorer client={createAuditLogsFixtureClient({ latencyMs: 0, scenario: 'empty' })} scope={{ type: 'platform' }} />)
    expect(await screen.findByText('No audit events in this time range')).toBeInTheDocument()
  })
})

const entry: LogEntry = {
  id: '1',
  timestamp: new Date('2026-08-13T11:35:28.000Z'),
  timestampNs: '1786225028000000000',
  line: 'hello',
  labels: { severity: 'INFO' },
}

describe('logs additions', () => {
  it('renders a Load more footer only when the host pages', async () => {
    const user = userEvent.setup()
    const onLoadMore = vi.fn()
    const { rerender } = render(<Logs.Root entries={[entry]}><Logs.Table /></Logs.Root>)
    expect(document.querySelector('[data-slot="logs-load-more"], [data-slot="logs-end"]')).toBeNull()

    rerender(<Logs.Root entries={[entry]} hasMore onLoadMore={onLoadMore}><Logs.Table /></Logs.Root>)
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(onLoadMore).toHaveBeenCalledOnce()

    rerender(<Logs.Root entries={[entry]} hasMore loadMoreError="boom" onLoadMore={onLoadMore}><Logs.Table /></Logs.Root>)
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn\'t load more. boom')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onLoadMore).toHaveBeenCalledTimes(2)

    rerender(<Logs.Root entries={[entry]} hasMore={false} onLoadMore={onLoadMore} labels={{ end: 'That\'s all' }}><Logs.Table /></Logs.Root>)
    expect(screen.getByText('That\'s all')).toBeInTheDocument()
  })

  it('renders custom detail sections, title and badge', async () => {
    const user = userEvent.setup()
    render(
      <Logs.Root
        entries={[entry]}
        renderDetailTitle={e => `Custom ${e.id}`}
        renderDetailBadge={() => <span>badge!</span>}
        renderDetail={() => <Logs.DetailSection title="Extra">more</Logs.DetailSection>}
      >
        <Logs.Table />
        <Logs.Detail />
      </Logs.Root>,
    )
    await user.click(screen.getByText('hello'))
    expect(screen.getByRole('heading', { name: 'Custom 1' })).toBeInTheDocument()
    expect(screen.getByText('badge!')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Extra' })).toBeInTheDocument()
    expect(screen.getByText('Labels')).toBeInTheDocument()
  })

  it('renders links through linkComponent, and unsafe hrefs as text', () => {
    function RouterLink({ to, children, ...rest }: { to: string, children: React.ReactNode }) {
      return <a data-router={to} {...rest}>{children}</a>
    }
    render(
      <Logs.Root entries={[]} linkComponent={RouterLink}>
        <Logs.Link href="/pods/a">a</Logs.Link>
        {/* eslint-disable-next-line react/dom-no-script-url -- the unsafe href is the point of the test */}
        <Logs.Link href="javascript:alert(1)">b</Logs.Link>
      </Logs.Root>,
    )
    expect(screen.getByRole('link', { name: 'a' })).toHaveAttribute('data-router', '/pods/a')
    expect(screen.queryByRole('link', { name: 'b' })).toBeNull()
    expect(screen.getByText('b')).toBeInTheDocument()
  })

  it('hides the Live toggle when unavailable and shows a stream\'s status', () => {
    const { rerender } = render(<Logs.Root entries={[]} liveAvailable={false}><Logs.LiveToggle /></Logs.Root>)
    expect(screen.queryByRole('button', { name: 'Live' })).toBeNull()
    rerender(<Logs.Root entries={[]} live liveStatus="reconnecting"><Logs.LiveToggle /></Logs.Root>)
    expect(screen.getByRole('button', { name: 'Reconnecting' })).toHaveAttribute('aria-pressed', 'true')
    rerender(<Logs.Root entries={[]} live={false} liveStatus="reconnecting"><Logs.LiveToggle /></Logs.Root>)
    expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('moves focus to a neighbour when the focused Live toggle goes away', () => {
    const { rerender } = render(
      <Logs.Root entries={[]} onRefresh={() => {}}>
        <Logs.Toolbar />
      </Logs.Root>,
    )
    screen.getByRole('button', { name: 'Live' }).focus()
    rerender(
      <Logs.Root entries={[]} onRefresh={() => {}} liveAvailable={false}>
        <Logs.Toolbar />
      </Logs.Root>,
    )
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Refresh logs' }))
  })

  it('can leave the timeline out of the explorer', () => {
    render(<Logs.Root entries={[entry]}><Logs.Explorer timeline={false} toolbar={<button type="button">extra</button>} /></Logs.Root>)
    expect(document.querySelector('[data-slot="logs-timeline"]')).toBeNull()
    expect(screen.getByRole('button', { name: 'extra' })).toBeInTheDocument()
  })
})
