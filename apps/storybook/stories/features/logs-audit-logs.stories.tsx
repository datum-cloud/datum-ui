import type { SetLogsSearchParams, SourceResourceRef } from '@datum-cloud/datum-ui/logs'
import type { AuditLogsFixtureClientOptions } from '@datum-cloud/datum-ui/logs/fixtures'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { AuditLogs, Logs, useAuditLogs, useAuditLogsUrlState } from '@datum-cloud/datum-ui/logs'
import { createAuditLogsFixtureClient } from '@datum-cloud/datum-ui/logs/fixtures'
import { useCallback, useState } from 'react'

const platform = { type: 'platform' } as const

/** One in-memory client per story render (no network). */
function useFixtureClient(options: AuditLogsFixtureClientOptions = {}) {
  const [client] = useState(() => createAuditLogsFixtureClient(options))
  return client
}

/** Objects link to a fake console route. */
function resolveLink(ref: SourceResourceRef) {
  return ref.resource && ref.name ? `#/${ref.resource}/${ref.name}` : null
}

const meta: Meta = {
  title: 'Features/Logs/Audit logs',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Audit logs from the Activity API (`AuditLogQuery`, `AuditLogFacetsQuery`) in the log explorer. Every '
          + 'filter, the search and the optional CEL box are applied by the server as escaped CEL. Audit logs '
          + 'can\'t be watched, so there is no Live toggle. Request and response bodies sit collapsed in the '
          + 'detail; they hold whatever a client sent, so this is for staff and provider tools. Every story uses '
          + '`createAuditLogsFixtureClient` from `@datum-cloud/datum-ui/logs/fixtures`; nothing touches the network.',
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
  const client = useFixtureClient()
  return (
    <div className="h-screen">
      <AuditLogs.Explorer client={client} scope={platform} resolveLink={resolveLink} celFilter rawObject />
    </div>
  )
}

function ErrorsOnlyStory() {
  const client = useFixtureClient()
  return (
    <div className="h-screen">
      <AuditLogs.Explorer client={client} scope={platform} defaultFilters={{ status: ['4xx', '5xx'] }} />
    </div>
  )
}

function ComposedStory() {
  const client = useFixtureClient()
  const router = useStoryParams()
  const { cel, onCelChange, ...view } = useAuditLogsUrlState(router)
  const audit = useAuditLogs({ client, scope: platform, ...view, cel, extra: 'verb != \'watch\'', pageSize: 20, resolveLink })
  return (
    <div className="flex h-screen flex-col">
      <p className="text-muted-foreground border-b px-3 py-2 font-mono text-xs">{`?${router.searchParams.toString()}`}</p>
      <Logs.Root {...view} {...audit}>
        <Logs.Explorer timeline={false} toolbar={<AuditLogs.CelFilter value={cel} onChange={onCelChange} />} />
      </Logs.Root>
    </div>
  )
}

function EmptyStory() {
  const client = useFixtureClient({ scenario: 'empty' })
  return <div className="h-screen"><AuditLogs.Explorer client={client} scope={platform} /></div>
}

function LoadingStory() {
  const client = useFixtureClient({ scenario: 'pending' })
  return <div className="h-screen"><AuditLogs.Explorer client={client} scope={platform} /></div>
}

function FailedStory() {
  const client = useFixtureClient({ scenario: 'error' })
  return <div className="h-screen"><AuditLogs.Explorer client={client} scope={platform} /></div>
}

export const Explorer: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The ready-made explorer with the CEL filter turned on and the whole event available as raw JSON.',
      },
    },
  },
  render: () => <ExplorerStory />,
}

export const ErrorsOnly: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Started with the Status filter on 4xx and 5xx.',
      },
    },
  },
  render: () => <ErrorsOnlyStory />,
}

export const Composed: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`useAuditLogs` spread onto `Logs.Root` next to `useAuditLogsUrlState` (backed by component state here), '
          + 'with `AuditLogs.CelFilter` in the toolbar and a fixed host filter (`extra`) that hides watch requests.',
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

export const Failed: Story = {
  render: () => <FailedStory />,
}

function FillPageStory() {
  const client = useFixtureClient()
  return (
    <div className="bg-card flex h-screen flex-col">
      <header className="flex h-[92px] shrink-0 items-center border-b px-4 text-sm font-medium">Host header</header>
      <AuditLogs.Explorer
        client={client}
        scope={platform}
        resolveLink={resolveLink}
        celFilter
        className="min-h-0 flex-1"
        explorer={{ layout: 'fill' }}
      />
    </div>
  )
}

export const FillPage: Story = {
  parameters: {
    docs: {
      description: {
        story: '`explorer={{ layout: \'fill\' }}` in a page body pinned below a header, flush to its edges.',
      },
    },
  },
  render: () => <FillPageStory />,
}
