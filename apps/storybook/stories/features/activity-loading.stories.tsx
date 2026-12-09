import type { ActivityClient, ActivityFilters } from '@datum-cloud/datum-ui/activity'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { Activity } from '@datum-cloud/datum-ui/activity'
import { createActivityFixtureClient } from '@datum-cloud/datum-ui/activity/fixtures'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@datum-cloud/datum-ui/card'
import { useEffect, useState } from 'react'

const scope = { type: 'project', projectId: 'acme-web' } as const

const meta: Meta = {
  title: 'Features/Activity/Loading',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Every loading state, held on screen so it can be looked at. Each story uses a client whose answer never '
          + 'comes (`scenario: \'pending\'` on the fixture client, or one request held back), so nothing resolves '
          + 'until you reload. In an app these states last as long as the request does; placeholders only appear '
          + 'after about 180ms, so a quick answer shows none. For a load that does finish, see the Slow story '
          + 'under Features/Activity.',
      },
    },
  },
}

export default meta
type Story = StoryObj

/** A client that never answers. */
function usePendingClient() {
  const [client] = useState(() => createActivityFixtureClient({ scenario: 'pending', liveEveryMs: 0 }))
  return client
}

/** A promise that stays pending, like a request that has not come back. */
const never = () => new Promise<never>(() => {})

function ExplorerFirstLoadStory() {
  const client = usePendingClient()
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const ExplorerFirstLoad: Story = {
  name: 'Explorer, first load',
  parameters: {
    docs: {
      description: {
        story:
          'Nothing has arrived yet. The placeholders have the page\'s shape, so nothing moves when rows replace '
          + 'them: a day header, rows with a 28px mark, a line and a time, and one thread (a header, then lines on '
          + 'the rail). The toolbar is usable throughout. Screen readers hear "Loading activity"; the blocks are '
          + 'hidden from them and stay still under reduced motion.',
      },
    },
  },
  render: () => <ExplorerFirstLoadStory />,
}

function PanelFirstLoadStory() {
  const client = usePendingClient()
  return (
    <div className="grid max-w-5xl gap-6 p-6 md:grid-cols-2">
      <Activity.Root client={client} scope={scope} pageSize={10}>
        <Card size="sm">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Five rows (limit 5)</CardDescription>
          </CardHeader>
          <CardContent>
            <Activity.Feed density="compact" limit={5} viewAll={{ href: '#/activity' }} />
          </CardContent>
        </Card>
      </Activity.Root>
      <Activity.Root client={client} scope={scope} pageSize={10}>
        <Card size="sm">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Three rows (limit 3)</CardDescription>
          </CardHeader>
          <CardContent>
            <Activity.Feed density="compact" limit={3} />
          </CardContent>
        </Card>
      </Activity.Root>
    </div>
  )
}

export const PanelFirstLoad: Story = {
  name: 'Compact panel, first load',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        story:
          'A compact feed draws as many placeholder rows as its `limit`, shaped like compact rows (a 16px mark, '
          + 'one line, the time inline), so the card is the height it will be once the rows arrive.',
      },
    },
  },
  render: () => <PanelFirstLoadStory />,
}

function SummaryLoadingStory() {
  const client = usePendingClient()
  return (
    <div className="flex max-w-xl flex-col gap-1 p-6">
      <h3 className="text-lg font-semibold">HTTPProxy api-gateway</h3>
      <Activity.Root client={client} scope={scope} pageSize={1}>
        <Activity.Summary />
      </Activity.Root>
    </div>
  )
}

export const SummaryLoading: Story = {
  name: 'Summary line',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        story: 'The one-line summary under a resource title: a mark and a line about as long as "Updated by Alice Nguyen · 3m ago".',
      },
    },
  },
  render: () => <SummaryLoadingStory />,
}

function RefetchStory() {
  // The first query is answered at once; any other query never is.
  const [client] = useState<ActivityClient>(() => {
    const base = createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    let first: string | undefined
    return {
      list: (request, options) => {
        const key = `${request.filter ?? ''}|${request.search ?? ''}`
        first ??= key
        return key === first ? base.list(request, options) : never()
      },
      facets: (request, options) => base.facets!(request, options),
    }
  })
  const [filters, setFilters] = useState<ActivityFilters>({ changeSource: 'human' })
  // Stands in for the reader changing a filter once the first rows are up.
  useEffect(() => {
    const timer = setTimeout(setFilters, 500, { changeSource: 'human', verbs: ['create'] })
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} filters={filters} onFiltersChange={setFilters}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const Refetch: Story = {
  name: 'Refetch, earlier rows kept',
  parameters: {
    docs: {
      description: {
        story:
          'A filter changed (Action is any of Created) and its answer has not come back. The rows from before stay '
          + 'where they are, dimmed, with a hairline of progress above them, and swap when the new ones land; '
          + 'there is no skeleton, and nothing jumps. The feed is `aria-busy` meanwhile. Dimming waits 150ms, so '
          + 'a quick answer shows none.',
      },
    },
  },
  render: () => <RefetchStory />,
}

function LoadingMoreStory() {
  // The first page is answered; the next one never is.
  const [client] = useState<ActivityClient>(() => {
    const base = createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    return {
      list: (request, options) => (request.continue ? never() : base.list(request, options)),
      facets: (request, options) => base.facets!(request, options),
    }
  })
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} defaultFilters={{}} pageSize={6}>
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const LoadingMore: Story = {
  name: 'Loading the next page',
  parameters: {
    docs: {
      description: {
        story:
          'The first six activities are in; the next page is on its way. The rows stay as they are and a small '
          + '"Loading more" sits at the end of the list, in the space "End of activity" will take.',
      },
    },
  },
  render: () => <LoadingMoreStory />,
}

function LinkedLoadingStory() {
  // The list is answered; the lookup of the linked activity by name never is.
  const [client] = useState<ActivityClient>(() => {
    const base = createActivityFixtureClient({ latencyMs: 0, liveEveryMs: 0 })
    return {
      list: (request, options) => (request.limit === 1 ? never() : base.list(request, options)),
      facets: (request, options) => base.facets!(request, options),
    }
  })
  return (
    <div className="h-screen p-6">
      <Activity.Root client={client} scope={scope} defaultSelectedName="act-from-a-shared-link">
        <Activity.Explorer />
      </Activity.Root>
    </div>
  )
}

export const LinkedActivity: Story = {
  name: 'A linked activity being looked up',
  parameters: {
    docs: {
      description: {
        story:
          'A shared link opened an activity that is not among the loaded rows, so it is being fetched by name. Its '
          + 'place is held above the list by one placeholder row, with Dismiss beside it; the list itself is ready.',
      },
    },
  },
  render: () => <LinkedLoadingStory />,
}
