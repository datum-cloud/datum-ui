import type { LogEntry } from '@datum-cloud/datum-ui/logs'
import type { Meta, StoryObj } from 'storybook-react-rsbuild'
import { AuditLogs, Events, facetsFromEntries, Logs } from '@datum-cloud/datum-ui/logs'
import {
  createAuditLogFixtures,
  createAuditLogsFixtureClient,
  createEventFixtures,
  createEventsFixtureClient,
} from '@datum-cloud/datum-ui/logs/fixtures'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { albLogEntries, logEntries } from '../helpers/logs-fixture'

const meta: Meta = {
  title: 'Features/Logs/Many rows',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The explorer with thousands of rows. The table renders only the rows near the view (with '
          + '`@tanstack/react-virtual`), so scrolling, selecting and paging stay quick however much is loaded. '
          + 'Rows that stream in at the top keep the rows you are reading where they are, unless you are at the top.',
      },
    },
  },
}

export default meta
type Story = StoryObj

const SAMPLES = [...logEntries, ...albLogEntries]
const STEP_MS = 250

/** `count` Loki entries, newest first, ending `offset` entries before now. */
function generate(count: number, offset = 0, prefix = 'row'): LogEntry[] {
  const now = Date.now()
  return Array.from({ length: count }, (_, i) => {
    const n = offset + i
    const sample = SAMPLES[n % SAMPLES.length]!
    const timestamp = new Date(now - n * STEP_MS)
    return { ...sample, id: `${prefix}-${n}`, timestamp, timestampNs: `${timestamp.getTime()}000000` }
  })
}

const TOTAL = 20_000
const PAGE = 1_000

/**
 * 20,000 rows in pages of 1,000, loaded as the end scrolls into view. Live
 * adds a row at the top every second.
 */
function ManyLokiRowsStory() {
  const [entries, setEntries] = useState(() => generate(PAGE))
  const [isFetchingMore, setIsFetchingMore] = useState(false)
  const [live, setLive] = useState(false)
  const liveCountRef = useRef(0)
  const facets = useMemo(() => facetsFromEntries(SAMPLES), [])

  const onLoadMore = useCallback(() => {
    setIsFetchingMore(true)
    setTimeout(() => {
      setEntries(prev => [...prev, ...generate(PAGE, prev.length - liveCountRef.current)])
      setIsFetchingMore(false)
    }, 400)
  }, [])

  useEffect(() => {
    if (!live)
      return
    const timer = setInterval(() => {
      liveCountRef.current++
      const [row] = generate(1, 0, `live-${liveCountRef.current}`)
      setEntries(prev => [{ ...row!, timestamp: new Date(), timestampNs: `${Date.now()}000000` }, ...prev])
    }, 1000)
    return () => clearInterval(timer)
  }, [live])

  return (
    <div className="h-screen">
      <Logs.Root
        entries={entries}
        facets={facets}
        live={live}
        onLiveChange={setLive}
        hasMore={entries.length - liveCountRef.current < TOTAL}
        isFetchingMore={isFetchingMore}
        onLoadMore={onLoadMore}
        onRefresh={() => {}}
      >
        <Logs.Explorer timeline={false} />
      </Logs.Root>
    </div>
  )
}

export const LokiRows: Story = {
  name: '20,000 log lines',
  render: () => <ManyLokiRowsStory />,
}

/** The fixtures are 23 minutes apart, so 6,000 of them span about 96 days. */
const LAST_120_DAYS = () => ({ from: new Date(Date.now() - 120 * 86_400_000).toISOString(), to: new Date().toISOString() })

function PageScrollStory() {
  const [client] = useState(() => createAuditLogsFixtureClient({
    events: createAuditLogFixtures(Date.now(), 500),
    latencyMs: 300,
  }))
  const [range] = useState(LAST_120_DAYS)
  return (
    <div className="p-4">
      <h1 className="mb-2 text-xl font-semibold">Audit logs</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        A page that scrolls, with no height given to the explorer (as in a portal page). The explorer is at most as
        tall as the viewport below its top, so its table scrolls and virtualises.
      </p>
      <AuditLogs.Explorer client={client} scope={{ type: 'platform' }} defaultTimeRange={range} pageSize={500} rawObject />
    </div>
  )
}

export const AuditLogsInAPage: Story = {
  name: 'Audit logs in a scrolling page',
  render: () => <PageScrollStory />,
}

function EventsStory() {
  const [client] = useState(() => createEventsFixtureClient({
    events: createEventFixtures(Date.now(), 400),
    latencyMs: 300,
    liveEveryMs: 1500,
  }))
  return (
    <div className="h-screen">
      <Events.Explorer client={client} scope={{ type: 'platform' }} pageSize={500} defaultLive />
    </div>
  )
}

export const EventsWithLive: Story = {
  name: 'Events, live',
  parameters: {
    docs: {
      description: {
        story: 'A new event streams in every 1.5s. Scroll down and they arrive above without moving the rows you are reading.',
      },
    },
  },
  render: () => <EventsStory />,
}
