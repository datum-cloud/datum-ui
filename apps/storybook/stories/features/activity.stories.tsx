import type { SetActivitySearchParams } from '@datum-cloud/datum-ui/activity'
import type { ActivityFixtureClientOptions } from '@datum-cloud/datum-ui/activity/fixtures'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Activity, useActivityUrlState } from '@datum-cloud/datum-ui/activity'
import {
  createActivityFixtureClient,
  createActivityThreadFixtures,
  nextLiveActivityFixture,
} from '@datum-cloud/datum-ui/activity/fixtures'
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
          'The full page, in one centred column. Each row is one sentence: who and what in medium weight, the rest '
          + 'quiet, wrapping onto a second line when long. Marks are 28px circles, with the interface (CLI, API, '
          + 'Terraform, MCP) as a badge on the corner and "via CLI" trailing the sentence. Consecutive changes by '
          + 'one actor through one interface gather under a header as a thread. The time is relative under Today '
          + 'and the time of day under earlier days. Click a row to open its details in place. The toolbar is one '
          + 'compact row: search, a Filter button, a live indicator, the time range and a display menu. Filter '
          + 'opens rule rows (`Where [Actor] [is any of] [Alice, Ben]`, joined by "and") over Action, Resource '
          + 'type, Actor and Interface; the chips beneath stay the summary. System activity is hidden by default: '
          + 'remove the "Hide system activity" chip, or turn on "Show system activity" in the display menu, to see '
          + 'controllers and service accounts, with repeats folded behind "+N similar".',
      },
    },
  },
  render: () => <ExplorerStory />,
}

function ThreadsStory() {
  const [client] = useState(() => createActivityFixtureClient({ activities: createActivityThreadFixtures(), liveEveryMs: 0 }))
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} defaultFilters={{}} defaultSelectedName="act-801" resolveLink={resolveLink}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const Threads: Story = {
  name: 'Threads and inline details',
  parameters: {
    docs: {
      description: {
        story:
          'Consecutive changes by the same actor through the same interface become one thread: the actor once, in a '
          + 'header ("Ben Ortiz via CLI", with the interface as a badge on the avatar), then the events on a rail '
          + 'beneath it, without the name ("Created ExportPolicy logs-to-grafana"). A thread shows four rows, then '
          + '"Show N more". Controllers get the Datum mark, and their repeats still fold behind "+N similar" inside '
          + 'the thread. A single change stays an ordinary row. One row is open here: its details sit in place '
          + 'beneath it (the exact time, the actor, the interface, the resource, the event id, then the Field / '
          + 'Before / After table). Click any row, or its chevron, to open another.',
      },
    },
  },
  render: () => <ThreadsStory />,
}

/** Ben Ortiz from the fixtures, as the host would know them from its session. */
const BEN = { uid: 'u-ben', email: 'ben@acme.dev' }

function CurrentUserStory() {
  const [client] = useState(() => createActivityFixtureClient({ activities: createActivityThreadFixtures(), liveEveryMs: 0 }))
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} currentUser={BEN} defaultSelectedName="act-801" resolveLink={resolveLink}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const CurrentUser: Story = {
  name: 'Your own activity',
  parameters: {
    docs: {
      description: {
        story:
          'Pass `currentUser` (the signed-in person\'s `uid`, `email` or `username`) and their own changes read "You" '
          + 'instead of their name: the thread header here is "You via CLI" where the Threads story has "Ben Ortiz '
          + 'via CLI". (Where someone else\'s change mentions them, the sentence says "you".) The avatar and its '
          + 'tooltip keep the name and email. The open row\'s details keep the full name too, followed by a quiet '
          + '"(you)". Everyone else, the filter options and the chips are unchanged.',
      },
    },
  },
  render: () => <CurrentUserStory />,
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
          + '(system activity hidden) is left out of the URL; removing that chip writes `source=all`. Rules made with '
          + 'the Filter button are written as the lists they stand for (`kinds=Secret`, `not_actors=…`).',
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
