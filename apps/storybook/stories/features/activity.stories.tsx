import type { SetActivitySearchParams } from '@datum-cloud/datum-ui/activity'
import type { ActivityFixtureClientOptions } from '@datum-cloud/datum-ui/activity/fixtures'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Activity, useActivityUrlState } from '@datum-cloud/datum-ui/activity'
import { createActivityFixtureClient, nextLiveActivityFixture } from '@datum-cloud/datum-ui/activity/fixtures'
import { Button } from '@datum-cloud/datum-ui/button'
import { useCallback, useState } from 'react'

const scope = { type: 'project', projectId: 'acme-web' } as const

/** One in-memory client per story render (no network). */
function useFixtureClient(options: ActivityFixtureClientOptions = {}) {
  const [client] = useState(() => createActivityFixtureClient(options))
  return client
}

/** Fixture resources link to a fake console route. */
function resolveLink({ resource }: { resource: { kind: string, name: string } }) {
  if (resource.kind === 'User')
    return null
  return { href: `#/${resource.kind.toLowerCase()}/${resource.name}` }
}

const meta: Meta = {
  title: 'Features/Activity',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Activity feed for the Activity API (`activity.miloapis.com`): who changed what, and when.\n\n'
          + '`Activity.Root` takes a `client` and a `scope`, runs `useActivityFeed` (paging, live updates, "N new" '
          + 'holding) and holds the view state. `Activity.Explorer` is the full page. For a panel or a one-line '
          + 'summary see Features/Activity/Composition. Every story here uses `createActivityFixtureClient` from '
          + '`@datum-cloud/datum-ui/activity/fixtures`; nothing touches the network.',
      },
    },
  },
}

export default meta
type Story = StoryObj

function ExplorerStory({
  client: options,
  live = true,
}: {
  client?: ActivityFixtureClientOptions
  live?: boolean
}) {
  const client = useFixtureClient({ liveEveryMs: 8_000, ...options })
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} defaultLive={live} resolveLink={resolveLink}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const Explorer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The full page. Each row is one sentence: who and what in medium weight, the rest quiet, a compact time '
          + 'at the right ("3m", "2h", then a date after a week) and a faint "via CLI" when the change didn\'t come '
          + 'from the console. The toolbar is search, one Filter menu (Action, Resource type, Actor, Interface, each '
          + 'with Include or Exclude), a live indicator, the time range and a display menu. System activity is hidden '
          + 'by default: remove the "Hide system activity" chip to see controllers and service accounts, with '
          + 'repeats folded behind "+N similar". Click a row for its detail.',
      },
    },
  },
  render: () => <ExplorerStory />,
}

function LiveArrivalsStory() {
  const client = useFixtureClient({ liveEveryMs: 0 })
  const emit = (count: number) => {
    for (let i = 0; i < count; i++)
      client.emit(nextLiveActivityFixture())
  }
  return (
    <div className="flex h-screen flex-col gap-3 p-6">
      <div className="flex items-center gap-2">
        <Button type="secondary" theme="outline" size="small" onClick={() => emit(1)}>Emit one</Button>
        <Button type="secondary" theme="outline" size="small" onClick={() => emit(3)}>Emit three</Button>
        <span className="text-muted-foreground text-xs">Scroll down first to see arrivals wait behind the pill.</span>
      </div>
      <div className="min-h-0 flex-1">
        <Activity.Root client={client} scope={scope} defaultLive defaultFilters={{}} pageSize={50}>
          <Activity.Explorer />
        </Activity.Root>
      </div>
    </div>
  )
}

export const LiveArrivals: Story = {
  name: 'Live arrivals',
  parameters: {
    docs: {
      description: {
        story:
          'Push activities through the fixture client\'s `emit()`. At the top of the list they slide in and are '
          + 'announced to screen readers. Scrolled down, they wait behind an "N new activities" pill so the list '
          + 'doesn\'t move under the reader; the pill (or scrolling back up) reveals them. The live dot pulses once '
          + 'per batch; click "Live" to pause. This story shows system activity too (`defaultFilters={{}}`), since '
          + 'half of the emitted fixtures are controller changes.',
      },
    },
  },
  render: () => <LiveArrivalsStory />,
}

function UrlStateStory() {
  // Stands in for a router's search params so the demo doesn't rewrite the
  // Storybook iframe URL. In an app, call useActivityUrlState() with no
  // arguments (History API) or pass React Router's useSearchParams() pair.
  const client = useFixtureClient({ liveEveryMs: 0 })
  const [params, setParams] = useState(() => new URLSearchParams())
  const setSearchParams = useCallback<SetActivitySearchParams>(update => setParams(prev => update(prev)), [])
  const view = useActivityUrlState({ searchParams: params, setSearchParams })
  const query = decodeURIComponent(params.toString())

  return (
    <div className="flex h-screen flex-col">
      <div className="bg-muted/40 border-b px-3 py-2 font-mono text-xs" data-testid="activity-url">
        <span className="text-muted-foreground">/activity</span>
        {query ? `?${query}` : ''}
      </div>
      <div className="min-h-0 flex-1 p-6">
        <Activity.Root client={client} scope={scope} {...view}>
          <Activity.Explorer />
        </Activity.Root>
      </div>
    </div>
  )
}

export const UrlState: Story = {
  name: 'URL state',
  parameters: {
    docs: {
      description: {
        story:
          '`useActivityUrlState()` keeps the filters (search included), time range, grouping and the open detail '
          + 'in the query string. Spread it onto `Activity.Root`. The bar above shows what it writes. The default '
          + '(system activity hidden) is left out of the URL; removing that chip writes `source=all`.',
      },
    },
  },
  render: () => <UrlStateStory />,
}

export const Empty: Story = {
  parameters: {
    docs: { description: { story: 'Nothing in the range: a quiet message, with Clear filters because the default filter is on.' } },
  },
  render: () => <ExplorerStory client={{ scenario: 'empty' }} live={false} />,
}

export const Forbidden: Story = {
  parameters: {
    docs: { description: { story: 'The API returned 403: a restricted scope, not an outage, so there is no Try again.' } },
  },
  render: () => <ExplorerStory client={{ scenario: 'forbidden' }} live={false} />,
}

export const ErrorState: Story = {
  name: 'Error',
  parameters: {
    docs: {
      description: {
        story: 'Storage is down (503). The feed retries twice with backoff, then shows the error with Try again.',
      },
    },
  },
  render: () => <ExplorerStory client={{ scenario: 'error' }} live={false} />,
}

export const Slow: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Every request takes 2.5s: one-line skeletons first, then the previous rows stay on screen under a hairline of progress while a filter change loads.',
      },
    },
  },
  render: () => <ExplorerStory client={{ scenario: 'slow' }} live={false} />,
}
