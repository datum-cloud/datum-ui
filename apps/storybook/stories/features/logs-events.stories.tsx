import type { SetLogsSearchParams, SourceResourceRef } from '@datum-cloud/datum-ui/logs'
import type { EventsFixtureClientOptions } from '@datum-cloud/datum-ui/logs/fixtures'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Events, Logs, useEventsLogs, useEventsUrlState } from '@datum-cloud/datum-ui/logs'
import { createEventsFixtureClient } from '@datum-cloud/datum-ui/logs/fixtures'
import { useCallback, useState } from 'react'

const scope = { type: 'project', projectId: 'acme-web' } as const

/** One in-memory client per story render (no network). */
function useFixtureClient(options: EventsFixtureClientOptions = {}) {
  const [client] = useState(() => createEventsFixtureClient(options))
  return client
}

/** Involved objects link to a fake console route. */
function resolveLink(ref: SourceResourceRef) {
  return ref.kind && ref.name ? `#/${ref.kind.toLowerCase()}/${ref.name}` : null
}

const meta: Meta = {
  title: 'Features/Logs/Events',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Kubernetes events from the Activity API (`EventQuery`, `EventFacetQuery`, the events.k8s.io watch) in the '
          + 'log explorer. `Events.Explorer` drops in; `useEventsLogs` returns the props for `Logs.Root` when you '
          + 'compose `Logs.*` yourself. Every story uses `createEventsFixtureClient` from '
          + '`@datum-cloud/datum-ui/logs/fixtures`; nothing touches the network.',
      },
    },
  },
}

export default meta
type Story = StoryObj

function useStoryParams() {
  const [params, setParams] = useState(() => new URLSearchParams())
  const setSearchParams = useCallback<SetLogsSearchParams>(update => setParams(prev => update(prev)), [])
  return { searchParams: params, setSearchParams }
}

function ExplorerStory() {
  const client = useFixtureClient({ liveEveryMs: 5_000 })
  return (
    <div className="h-screen">
      <Events.Explorer client={client} scope={scope} resolveLink={resolveLink} defaultLive rawObject />
    </div>
  )
}

function WarningsOnlyStory() {
  const client = useFixtureClient({ liveEveryMs: 0 })
  return (
    <div className="h-screen">
      <Events.Explorer client={client} scope={scope} resolveLink={resolveLink} defaultFilters={{ type: ['Warning'] }} />
    </div>
  )
}

function ComposedStory() {
  const client = useFixtureClient({ liveEveryMs: 0 })
  const router = useStoryParams()
  const view = useEventsUrlState(router)
  const events = useEventsLogs({
    client,
    scope,
    ...view,
    pageSize: 15,
    resolveLink,
    columns: ['time', 'type', 'reason', 'object', 'message'],
  })
  return (
    <div className="flex h-screen flex-col">
      <p className="text-muted-foreground border-b px-3 py-2 font-mono text-xs">{`?${router.searchParams.toString()}`}</p>
      <Logs.Root {...view} {...events}>
        <Logs.Explorer timeline={false} />
      </Logs.Root>
    </div>
  )
}

function EmptyStory() {
  const client = useFixtureClient({ scenario: 'empty' })
  return <div className="h-screen"><Events.Explorer client={client} scope={scope} /></div>
}

function LoadingStory() {
  const client = useFixtureClient({ scenario: 'pending' })
  return <div className="h-screen"><Events.Explorer client={client} scope={scope} /></div>
}

function ForbiddenStory() {
  const client = useFixtureClient({ scenario: 'forbidden' })
  return <div className="h-screen"><Events.Explorer client={client} scope={scope} /></div>
}

export const Explorer: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The ready-made explorer, live: a new event streams in every few seconds. Rows link their involved object.',
      },
    },
  },
  render: () => <ExplorerStory />,
}

export const WarningsOnly: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Started with the Type filter on Warning: sent to the server as `type=Warning`.',
      },
    },
  },
  render: () => <WarningsOnlyStory />,
}

export const Composed: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`useEventsLogs` spread onto `Logs.Root` next to `useEventsUrlState` (here backed by component state rather '
          + 'than the address bar), with fewer columns and a smaller page so Load more shows.',
      },
    },
  },
  render: () => <ComposedStory />,
}

export const Empty: Story = {
  render: () => <EmptyStory />,
}

export const Loading: Story = {
  render: () => <LoadingStory />,
}

export const Forbidden: Story = {
  render: () => <ForbiddenStory />,
}

/**
 * A host page that pins its body below a fixed header, like a portal's list
 * pages: the explorer fills the rest of the viewport, flush to its edges.
 */
function FillPageStory({ collapsed }: { collapsed?: boolean }) {
  const client = useFixtureClient({ liveEveryMs: 0 })
  return (
    <div className="bg-card flex h-screen flex-col">
      <header className="flex h-[92px] shrink-0 items-center border-b px-4 text-sm font-medium">Host header</header>
      <Events.Explorer
        client={client}
        scope={scope}
        resolveLink={resolveLink}
        className="min-h-0 flex-1"
        explorer={{ layout: 'fill', defaultFiltersCollapsed: collapsed }}
      />
    </div>
  )
}

export const FillPage: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`explorer={{ layout: \'fill\' }}` in a page body pinned below a header: the explorer fills the area edge '
          + 'to edge and top to bottom, with the sidebar and the table scrolling inside it.',
      },
    },
  },
  render: () => <FillPageStory />,
}

export const FiltersHidden: Story = {
  parameters: {
    docs: {
      description: {
        story: '`defaultFiltersCollapsed`: the sidebar starts hidden, with Show filters at the start of the toolbar.',
      },
    },
  },
  render: () => <FillPageStory collapsed />,
}
