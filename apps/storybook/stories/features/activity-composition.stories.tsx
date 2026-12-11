import type { ActivityLinkResolver } from '@datum-cloud/datum-ui/activity'
import type { ActivityFixtureClientOptions } from '@datum-cloud/datum-ui/activity/fixtures'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Activity } from '@datum-cloud/datum-ui/activity'
import { ACTIVITY_FIXTURE_RESOURCES, createActivityFixtureClient } from '@datum-cloud/datum-ui/activity/fixtures'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@datum-cloud/datum-ui/card'
import { useState } from 'react'

const scope = { type: 'project', projectId: 'acme-web' } as const

function useFixtureClient(options: ActivityFixtureClientOptions = {}) {
  const [client] = useState(() => createActivityFixtureClient({ liveEveryMs: 0, ...options }))
  return client
}

const resolveLink: ActivityLinkResolver = ({ resource }) =>
  resource.kind === 'User' ? null : { href: `#/${resource.kind.toLowerCase()}/${resource.name}` }

const meta: Meta = {
  title: 'Features/Activity/Composition',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The smaller compositions. A panel is `Activity.Feed density="compact" limit={5}` with a View all link; '
          + 'a resource header uses `Activity.Summary`. Mount `Activity.Detail` (the sheet) anywhere inside Root and '
          + 'rows open it; leave it out and rows are plain text. (The Explorer opens details in place instead.) Raw JSON is staff-only and off unless `rawObject` is set. '
          + 'System activity is hidden by default everywhere; pass `defaultFilters={{}}` to show it.',
      },
    },
  },
}

export default meta
type Story = StoryObj

function PanelStory() {
  const client = useFixtureClient({ liveEveryMs: 8_000 })
  return (
    <div className="grid max-w-5xl gap-6 md:grid-cols-2">
      <Activity.Root client={client} scope={scope} pageSize={10} defaultLive resolveLink={resolveLink}>
        <Card size="sm">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Across Acme Web</CardDescription>
            <CardAction><Activity.LiveStatus /></CardAction>
          </CardHeader>
          <CardContent>
            <Activity.Feed density="compact" limit={5} viewAll={{ href: '#/activity' }} />
          </CardContent>
        </Card>
        <Activity.Detail />
      </Activity.Root>

      <Activity.Root
        client={client}
        scope={scope}
        pageSize={10}
        lockedFilters={{ changeSource: 'system' }}
      >
        <Card size="sm">
          <CardHeader>
            <CardTitle>Controller activity</CardTitle>
            <CardDescription>System changes only (locked filter)</CardDescription>
          </CardHeader>
          <CardContent>
            <Activity.Feed density="compact" limit={4}>
              <Activity.ViewAll href="#/activity?source=system" label="All system changes" />
            </Activity.Feed>
          </CardContent>
        </Card>
      </Activity.Root>
    </div>
  )
}

export const Panel: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Compact rows for a card or a home column: small marks on a thin rail, one sentence, the time inline '
          + '("· 3m"), and consecutive similar events merged. `limit` counts visible rows; lower Root\'s `pageSize` '
          + 'to match. The View all link is a prop (`viewAll`) or a child (`<Activity.ViewAll />`). The left panel '
          + 'opens a detail because `Activity.Detail` is mounted; the right one has none, so its rows are not '
          + 'clickable.',
      },
    },
  },
  render: () => <PanelStory />,
}

const RESOURCES = [
  { title: 'HTTPProxy api-gateway', resource: { uid: ACTIVITY_FIXTURE_RESOURCES.apiGateway.uid } },
  { title: 'Workload web (and its instances)', resource: { apiGroup: 'compute.datumapis.com', name: 'web', match: 'prefix' as const } },
  { title: 'Secret tls-cert', resource: { uid: ACTIVITY_FIXTURE_RESOURCES.secret.uid } },
]

function SummaryStory() {
  const client = useFixtureClient()
  const empty = useFixtureClient({ scenario: 'empty' })
  return (
    <div className="flex max-w-xl flex-col gap-6">
      {RESOURCES.map(r => (
        <div key={r.title} className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">{r.title}</h3>
          <Activity.Root client={client} scope={scope} resource={r.resource} defaultFilters={{}} pageSize={1}>
            <Activity.Summary href={`#/activity?resource=${encodeURIComponent(r.title)}`} />
          </Activity.Root>
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold">Domain new.acme.dev</h3>
        <Activity.Root client={empty} scope={scope} pageSize={1}>
          <Activity.Summary />
        </Activity.Root>
      </div>
    </div>
  )
}

export const Summary: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'One line under a resource title: "Updated by Alice Nguyen · 3m ago". Hover for the full sentence and '
          + 'the exact time. With an `href` it links to the filtered feed; without one, and with `Activity.Detail` '
          + 'mounted, it opens the detail. These show system changes too (`defaultFilters={{}}`), so a controller '
          + 'can be the latest actor.',
      },
    },
  },
  render: () => <SummaryStory />,
}

function DetailStory({ pick, rawObject = false }: { pick: 'changes' | 'cli', rawObject?: boolean }) {
  const client = useFixtureClient()
  const [selected] = useState(() => {
    const match = pick === 'changes'
      ? client.activities.find(a => (a.spec.changes?.length ?? 0) > 1)
      : client.activities.find(a => a.spec.interface?.type === 'cli')
    return match?.metadata.name ?? null
  })
  return (
    <Activity.Root client={client} scope={scope} defaultSelectedName={selected} resolveLink={resolveLink}>
      <div className="max-w-3xl">
        <Activity.Feed />
      </div>
      <Activity.Detail rawObject={rawObject} />
    </Activity.Root>
  )
}

export const DetailWithChanges: Story = {
  name: 'Detail with changes',
  parameters: {
    docs: {
      description: {
        story:
          'The detail sheet opened on an update: the sentence as the title, who and exactly when beneath it, then '
          + 'actor, resource, interface (client-reported) and source as compact key/values. Changes are a Field / '
          + 'Before / After table with human field labels, the old value struck through; long values truncate with '
          + 'More. The ⋯ beside a value filters by it when filters are on screen.',
      },
    },
  },
  render: () => <DetailStory pick="changes" />,
}

export const DetailWithRawObject: Story = {
  name: 'Detail with raw object (staff tools)',
  parameters: {
    docs: {
      description: {
        story:
          'For staff and provider tools only: `<Activity.Detail rawObject />` adds the Activity as JSON, collapsed '
          + 'until shown, with a copy button. Customer pages leave it off (the default). The activity here came '
          + 'through the CLI, so the detail also shows the client-reported interface.',
      },
    },
  },
  render: () => <DetailStory pick="cli" rawObject />,
}

function CustomCompositionStory() {
  const client = useFixtureClient({ liveEveryMs: 8_000 })
  return (
    <Activity.Root client={client} scope={scope} defaultLive resolveLink={resolveLink}>
      <div className="flex max-w-3xl flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Activity.Search />
          <Activity.Filters controls={['actor', 'kind']} />
          <div className="ml-auto flex items-center gap-1">
            <Activity.LiveToggle />
            <Activity.GroupToggle />
            <Activity.DisplayOptions />
          </div>
        </div>
        <Activity.ActiveFilters />
        <Activity.Feed verb timestamp="absolute" />
      </div>
      <Activity.Detail />
    </Activity.Root>
  )
}

export const CustomComposition: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Parts assembled by hand: search, a Filter button limited to Actor and Resource type, the live '
          + 'indicator, the group toggle as a quiet button, the display menu (which holds "Show system activity"), '
          + 'chips, and a feed with verb labels and absolute times turned on.',
      },
    },
  },
  render: () => <CustomCompositionStory />,
}
