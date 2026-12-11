# Logs

Compound primitives for a Vercel-style log explorer. Host apps fetch Loki `query_range` / label APIs; this package presents the data, holds UI state, and helps build LogQL.

```tsx
import {
  flattenLokiStreams,
  facetsFromEntries,
  buildLogQL,
  Logs,
} from '@datum-cloud/datum-ui/logs'

const entries = flattenLokiStreams(response)

<Logs.Root
  entries={entries}
  facets={facetsFromEntries(entries)}
  timeRange={timeRange}
  filters={filters}
  search={search}
  live={live}
  onTimeRangeChange={setTimeRange}
  onFiltersChange={setFilters}
  onSearchChange={setSearch}
  onLiveChange={setLive}
  onRefresh={refetch}
>
  <Logs.Explorer />
</Logs.Root>
```

`buildLogQL({ matchers: filters, lineContains: search })` produces a LogQL selector for `/loki/api/v1/query_range`. Label names must match `[a-zA-Z_][a-zA-Z0-9_]*`; anything else is dropped. Path, HTTP method, and status are parsed from the line for display, and from Envoy/OTEL stream labels (`method`, `path`, `response_code`, `duration`) when the Body is empty. They are not Loki stream matchers unless the host actually indexed them as labels.

Import demo Loki JSON from `@datum-cloud/datum-ui/logs/fixtures` (`queryRangeFixture` for mixed app logs, `albQueryRangeFixture` for a sanitised staging ALB `query_range`). The ALB sample keeps an empty line and HTTP fields on labels — the explorer reconstructs the access-log view from those attributes.

The host owns fetching. Facet checkboxes and search in Storybook filter client-side for the demo; in production, rebuild LogQL and refetch. `Live` is a pressed-state toggle (`onLiveChange`). Polling, tailing, and sliding the time window are host responsibilities.

`filterEntries(entries, filters, search)` is the client-side helper behind those demos. Search matches the line, plus the fields the table shows for a label-only access log (method, path, status, host via `searchableLogText`). It does not look at other labels such as `request_id` or `user_agent`, so every hit is visible on screen.

`columns` accepts built-in ids and column objects. Unknown ids are skipped with a console warning in development rather than throwing, so a typo or a stale URL-driven column list degrades to a narrower table.

The table shows one state at a time. Skeleton rows appear only while loading with nothing to show; an error with no rows renders the in-table error state; an error while rows are already on screen (a failed refresh) keeps the rows and shows a slim `logs-error-banner` above them with the message and Retry.

## Many rows

The table renders only the rows near the view, with [`@tanstack/react-virtual`](https://tanstack.com/virtual) (an optional peer dependency of the package: install it alongside `@datum-cloud/datum-ui` to use `/logs`). Tens of thousands of entries scroll, select and page without slowing down. Spacer rows stand in for the rest, inside the same `<table>`, so the sticky header and the column widths line up as before. The table carries `aria-rowcount` (header included) and each row its `aria-rowindex`, so assistive tech knows the full size.

- ↑/↓ (or `j`/`k`) and the detail panel's arrows scroll the selected row into view. So does a row selected from outside (a `log=` link) once it has loaded.
- A row that holds focus (a link in a cell) stays rendered while it is scrolled away.
- Rows added at the top, such as Live arrivals, keep the rows you are reading where they are. At the very top the new rows show, as in a log tail.
- The Load more footer loads one page each time it comes within 200px of view, and goes on only while it is still in view once the new rows have rendered.

Each line is parsed for the table once per `LogEntry` object, and a row re-renders only when its entry or selection changes, so pass the same entry objects for rows that haven't changed and don't mutate them. `Logs.Root` buckets entries for the histogram only when something reads it (the timeline).

**Sizing.** Virtualising needs a scroller with a bounded height. By default (`layout="auto"`) `Logs.Explorer` fills a bounded layout, and is never taller than the viewport below its top (nor shorter than 24rem when the content is taller). On a page that scrolls, with no height given to the explorer, its table therefore scrolls inside it rather than growing the page. To size it yourself, pass a height or a `max-h-*` in `className` (on `Events.Explorer` and `AuditLogs.Explorer`, through `explorer={{ className }}`). `max-h-none` lifts the cap, but a table that grows with the page renders every row. If you compose `Logs.Table` yourself, give its container a bounded height.

**Filling a page.** When the host gives the explorer a bounded area, such as a page body pinned to the viewport or a `flex-1 min-h-0` child of one, pass `layout="fill"`: the explorer takes its parent's full height and width with no viewport cap, and the filter sidebar and the table each scroll inside it. It draws no outer border, radius or padding in either layout, so it sits flush against the host's edges; give `Logs.Root` (or the source explorer's `className`) `h-full` or `flex-1 min-h-0` so the height reaches it.

```tsx
<div className="flex h-[calc(100svh-var(--header-h))] flex-col">
  <Events.Explorer client={events} scope={scope} className="min-h-0 flex-1" explorer={{ layout: 'fill' }} />
</div>
```

## URL state

`useLogsUrlState()` keeps the time range, filters, search, live toggle and open row in the query string, so a refresh, the back button or a shared link reopens the same view. Spread its result onto `Logs.Root`, and read the same values to build the query:

```tsx
import { buildLogQL, Logs, resolveLogTimeRange, useLogsUrlState } from '@datum-cloud/datum-ui/logs'

const logsState = useLogsUrlState()
const query = buildLogQL({ matchers: logsState.filters, lineContains: logsState.search })
const { from, to } = resolveLogTimeRange(logsState.timeRange)

<Logs.Root {...logsState} entries={entries} onRefresh={refetch}>
  <Logs.Explorer />
</Logs.Root>
```

With no arguments it reads and writes `window.location` through the History API. That suits plain pages and Next.js App Router, which follows History API calls. If a client router owns the URL (React Router, TanStack Router), pass its search params instead. Writing `window.history` behind the router's back leaves its location stale, and its next navigation can drop these params:

```tsx
const [searchParams, setSearchParams] = useSearchParams()
const logsState = useLogsUrlState({ searchParams, setSearchParams })
```

The URL looks like `?range=last-1h&filter=severity:ERROR&filter=service_name:waf&q=timeout&live=1&log=<entry id>`. A hand-picked range is written as `from` and `to` ISO timestamps instead of `range`. Defaults are left out, params the app owns are kept, and malformed values fall back to defaults so an old or hand-edited link still opens. Changes replace the current history entry; pass `history: 'push'` to add one per change. Pass `prefix: 'logs.'` when two explorers share a page or a key clashes with one the app uses, and `defaultTimeRange` if the page doesn't default to the last 30 minutes.

A preset range is resolved to "now" when the URL is read, and the hook hands back the same `timeRange` object until one of its own params changes, so it is safe to use as a query key. Call `resolveLogTimeRange` before each refresh as usual. `parseLogsUrlState` and `writeLogsUrlState` are the same conversion without React, for loaders or server code.

The open row (`log`) is an entry id, which is only stable while the same query returns the same lines. On a link with a preset range the row may have scrolled out of the window, and the detail panel simply stays closed.

## Time range

The sidebar time control leads with relative presets (`LOG_TIME_PRESETS`: last 15 minutes through last 7 days) and keeps the absolute date/time picker beside them. Picking a preset stores its key on `LogTimeRange.preset`; hand-picked ranges have no `preset`. Before each refresh or poll, call `resolveLogTimeRange(range)` to re-anchor a preset window to "now" — absolute ranges pass through unchanged. `logTimeRangeLabel(range)` gives the same text the trigger shows.

```ts
const query = resolveLogTimeRange(timeRange) // { from, to, preset: 'last-30m' } slid to now
```

## Timeline

`Logs.Explorer` renders `Logs.Timeline` between the toolbar and the table: a histogram of log volume across the time range with the selected row's bucket highlighted. Without a `histogram` prop, `Logs.Root` buckets the loaded `entries` across `timeRange` (60 buckets), which only reflects the page you fetched. For the whole window, pass server-side counts:

```tsx
<Logs.Root
  entries={entries}
  histogram={buckets} // LogHistogramBucket[]: { start, end, count }
  timeRange={timeRange}
>
```

A LogQL `count_over_time` range query (`sum(count_over_time({...}[step]))` with `step = (to - from) / 60`) maps directly onto `LogHistogramBucket`.

`facetsFromEntries` defaults to `severity`, `service_name`, and `resource_name`. Pass a name list as the second argument to include other labels.

## Facet options from Loki

`facetsFromEntries` only sees the rows you fetched. If those rows came from a query that already applies the user's facet selections, ticking `200` refetches only 200s and every other status code drops out of the list. The counts also only cover the page (around 100 lines), not the window.

To keep every option listed with its real total for the time range, fetch facets separately, scoped by the page's own matchers but not by the user's selections or search:

```ts
import { buildLogFacetCountQuery, facetFromLokiCounts } from '@datum-cloud/datum-ui/logs'

const query = buildLogFacetCountQuery({
  label: 'response_code',
  matchers: { route_name: [routeName] }, // page scope only
  timeRange: resolveLogTimeRange(timeRange),
})
// sum by (response_code) (count_over_time({route_name="..."}[1800s]))
// Run as an instant query: GET /loki/api/v1/query?query=...&time=<timeRange.to>

const facet = facetFromLokiCounts('response_code', response, { label: 'Status code' })
```

Run one query per facet, in parallel, and refetch them when the time range or scope changes, not when filters change. Loki can group by indexed stream labels and by structured metadata. A facet derived in the browser from several labels (such as the Host column, via `logRequestHost`) has no single label to group by, so keep building that one from entries.

Whatever the facets contain, `Logs.Filters` always lists the values that are ticked, so a selection can always be cleared.

On a single-resource page, query with that matcher already applied, pass only the remaining facets (usually `severity`), and hide implied columns:

```tsx
<Logs.Root
  entries={entries}
  facets={facets.filter(facet => facet.name === 'severity')}
  columns={['time', 'severity', 'status', 'path', 'message']}
>
  <Logs.Explorer />
</Logs.Root>
```

HTTP access logs can swap Resource for Host. The Host cell uses `logRequestHost(labels)`: an explicit `host` label first, then the name the client asked for (`requested_server_name`, `x_forwarded_host`), then the upstream `authority`, then `resource_name`. Built-in columns size themselves (`hug` Time/Status, `fixed` Host/Resource, `fill` Path/Message) so hosts do not need table CSS:

```tsx
<Logs.Root
  entries={entries}
  columns={['time', 'status', 'host', 'path']}
>
  <Logs.Explorer />
</Logs.Root>
```

Mix built-in ids with custom columns. Custom columns default to `fixed` / 160px:

```tsx
<Logs.Root
  entries={entries}
  columns={[
    'time',
    'status',
    {
      id: 'request_id',
      header: 'Request ID',
      size: 'fixed',
      width: 180,
      cell: ({ entry }) => entry.labels.request_id ?? '—',
    },
    'path',
  ]}
>
  <Logs.Explorer />
</Logs.Root>
```

## Detail panel

For HTTP entries the Request section lists method, status, duration, path, search params, and, when the entry carries a User-Agent (`user_agent`, `http_user_agent`, `useragent`, `ua`, or `http.user_agent` label), a Client row. `parseUserAgent` turns the header into a short summary such as "Chrome 128 on macOS" or "Safari 17 on iOS 17.5.1" with a device icon (desktop, mobile, tablet, bot) and shows the raw string underneath with a copy button. The parser is intentionally small: mainstream browsers and their forks, iOS / Android / Windows / macOS / Linux / ChromeOS, common CLI and SDK clients (curl, python-requests, Go, okhttp, axios), and anything that names itself a bot or probe. Desktop OS versions are not shown because browsers freeze or blur them. `logUserAgent(labels)` and `parseUserAgent(raw)` are exported for hosts that want the same summary elsewhere.

Assemble a custom chrome with `Logs.Filters`, `Logs.Toolbar`, `Logs.Timeline`, `Logs.Table`, and `Logs.Detail` instead of `Logs.Explorer`. On desktop, `Logs.Detail` overlays the table — wrap both in a `relative` container so the panel has a positioning ancestor.

## Paging, detail sections, links and live state

These props are for hosts whose source isn't Loki. Without them the explorer behaves exactly as above.

**Paging.** Pass `onLoadMore` with `hasMore`, and the table ends in a footer that loads the next page when it scrolls within 200px of view (and has a Load more button for the keyboard). `isFetchingMore` shows progress; `loadMoreError` stops scroll-loading and shows the message with Retry. Once `hasMore` is false the footer reads "End of results" (`labels.end`).

**Detail sections.** `renderDetail(entry)` renders extra sections after Message, `renderDetailTitle(entry)` replaces the title, and `renderDetailBadge(entry)` the badge beside it. `Logs.DetailSection` is a titled section in the panel's own style, with an optional `actions` slot. A `LogEntry` can carry its source record as `data`, so a custom column or section reads the original object rather than the flattened labels.

**Links.** `Logs.Link` renders a link inside a cell or a section: through Root's `linkComponent` when given (it receives `href` and `to`, so React Router's and Next's `Link` both work), without also selecting the row. Only `http:`, `https:`, protocol-relative, root-relative and relative hrefs become links; anything else renders as text.

**Live.** `liveAvailable={false}` hides the Live toggle (a source that can't stream, or one the server refused; focus moves to the next toolbar control if the toggle had it). `liveStatus` (`connecting`, `live`, `reconnecting`, `error`) changes its label while Live is on.

**Labels.** `labels` renames the search placeholder, the empty and error titles, the end-of-results line and the detail panel's accessible title.

**Explorer.** `<Logs.Explorer timeline={false} />` leaves out the histogram; `toolbar` adds controls after the search; `layout="fill"` fills a bounded parent (see Sizing).

**Look.** The explorer follows `DataTable`'s compact density, as in Datum's list tables. The toolbar is a 40px bar with a borderless search and `xs` controls (Live, Refresh, Export, and a `toolbar` slot). The table has a 36px header in small caps on the table-header surface, `px-4 py-2` rows with a divider between columns, a light hover, and a muted fill for the open row. Text columns are sans-serif. Monospace is kept for timestamps, status codes and paths. The filter sidebar is 240px, as in the portals' list rail: a Filters header with the active count and Clear, the time range, then a collapsible group per facet with its own count and Clear.

**Hiding the filters.** On desktop the sidebar has a hide button on its edge, and a Show filters button takes its place at the start of the toolbar. Focus moves between the two. It starts shown. `defaultFiltersCollapsed` starts it hidden, and `filtersCollapsed` with `onFiltersCollapsedChange` lets the host control it (to remember the choice, for example). Below desktop, filters open in a sheet from the Filters button as before. The `LogsToolbar` part takes a `leading` slot for controls before the search.

`useLogsUrlState` keeps at most 50 values per filter from a URL, and drops values over 512 characters, so a crafted link can't build a huge query.

## Events and audit logs

Kubernetes events and audit logs from the Activity API (`activity.miloapis.com/v1alpha1`) are thin data sources over this explorer. Each has a client interface with an HTTP client, a hook that returns the props for `Logs.Root`, and a ready-made explorer. Scopes are the Activity feature's `ActivityScope` (project, org, user, or platform), and requests go to the scope's control plane (`activityScopePath`), so the same `baseUrl` and proxy work for both.

```tsx
import { AuditLogs, createAuditLogsHttpClient, createEventsHttpClient, Events } from '@datum-cloud/datum-ui/logs'

const events = createEventsHttpClient({ baseUrl: '/api/internal', fetch: unwrapProxyFetch })
const audit = createAuditLogsHttpClient({ baseUrl: '/api/internal', fetch: unwrapProxyFetch })

<Events.Explorer client={events} scope={{ type: 'org', orgId }} resolveLink={toConsoleUrl} defaultLive />
<AuditLogs.Explorer client={audit} scope={{ type: 'platform' }} celFilter />
```

Both default to the last 24 hours and leave the timeline out: the APIs have no per-bucket counts, and bucketing only the loaded pages would draw an empty window before the oldest loaded row. Every part of the view is controllable, as on `Logs.Root` (`filters`, `search`, `timeRange`, `selectedId`, each with `default…` and `on…Change`). For the address bar, use `useEventsUrlState()` / `useAuditLogsUrlState()` (`useLogsUrlState` with those defaults; the audit one adds `cel` / `onCelChange`). Facet selections are written as `filter=type:Warning`.

To compose `Logs.*` yourself, spread a hook's result next to the view state:

```tsx
const view = useEventsUrlState({ searchParams, setSearchParams })
const source = useEventsLogs({ client: events, scope, ...view, resolveLink })

<Logs.Root {...view} {...source} linkComponent={Link}>
  <Logs.Explorer timeline={false} />
</Logs.Root>
```

The hooks return `entries` (each `LogEntry` keeps the event in `data`; `eventFromEntry` / `auditEventFromEntry` read it back), `facets`, loading and error state, paging (`hasMore`, `onLoadMore`, …), `onRefresh`, `columns`, the three detail renderers, `liveAvailable` / `liveStatus` and `labels`. Paging follows the query's continue token; a page that fails is retried by the next Load more, and a cursor the server rejects (expired, or issued for other parameters) starts over from page one. Transient (non-4xx) failures are retried twice with backoff. A permission error reads "You don't have permission to view events here."

`resolveLink` gets a `SourceResourceRef` (an event's involved or related object, with `kind` and `apiVersion`; an audit event's `objectRef`, with `resource` and `apiGroup`) and returns an href, or nothing for plain text. Pass a stable function.

### Events

Rows are `time` (last seen), `type`, `reason`, `object` (the involved object, linked), `message`, `count` (×N for a series) and `source` (the reporting controller); `columns` picks and orders them. Warning and Normal are badges with their word, not colour alone. The detail adds the involved and related objects, every event field (first and last seen, count, action, source and instance, name and UID with copy buttons) and, with `rawObject`, the event as JSON.

Filters are Type, Reason, Kind, Namespace and Source, with options and counts from `EventFacetQuery` for the scope and range (or counted from the loaded rows when the client has no `facets`). `EventQuery` filters with a Kubernetes field selector, which has no OR and no escaping, so a filter goes to the server only when it is one value with no `,`, `=` or `!` in it. A field with several values (Warning or Normal; two reasons) and the search text (`EventQuery` has no full-text search) are applied to the loaded rows with `matchEvent`, and the hook keeps reading pages until 25 rows match or it has read 10 pages for the query; the table's Load more carries on from there. `planEventQuery(filters, search)` shows the split.

Live streams the events.k8s.io watch at the scope's control plane (`GET …/apis/events.k8s.io/v1/events?watch=true`) while the range is a preset (it runs to now), never for user scope, and only with a client that has `watch`. It behaves like the activity feed's stream: a 2xx counts as connected, a proxy's clean idle close resumes from the last resourceVersion, errors back off up to eight attempts, the stream closes while the tab is hidden and reopens with a page-one fetch to cover the gap, and 401/403 hides the toggle. The watch is opened without a field selector; every arrival is checked with `matchEvent` and the time range. An event is one row: a newer observation of the same event (a series count going up) replaces the older one. Pausing keeps what streamed in.

### Audit logs

Rows are `time` (request received), `status` (the response code in its class's colour), `verb`, `resource` (`secrets tls-cert`, linked), `namespace`, `user` and `client` (`kubectl v1.31.2`, from the user agent). A Kubernetes service account shows as `namespace/name` with a key icon, other `system:` identities with a chip icon; both have their kind in screen-reader text. The detail adds the request (audit ID, URI, received and completed times, latency, stage, level), the user (groups, impersonation, source IPs, user agent), the response status, the object, annotations, and the request and response bodies, each collapsed until opened. Bodies hold whatever a client sent: this is for staff and provider tools. `payloads={false}` leaves them out; `rawObject` adds the whole event as JSON.

Filters are Verb, Status (2xx to 5xx, counted from the status-code facet), Resource, API group (`core` for the unnamed group), Namespace and User, all applied by the server: `buildAuditLogCel` ANDs the fields, ORs values with `in`, and puts every value through `celString`. The search matches the object name, namespace, resource or username as a case-sensitive substring, or an audit ID exactly. `extra` is the host's fixed CEL, ANDed with everything (facets included).

`celFilter` (or `AuditLogs.CelFilter` in your own toolbar) adds a CEL button with a free-form filter, ANDed in parentheses. One whose brackets or strings don't close, or that has a `//` comment, could close the clauses around it, so it is refused in the box (`auditCelProblem`) and never sent; the server reports anything else it can't compile in the table's error state. Audit logs can't be watched, so there is no Live toggle.

### Fixtures

`@datum-cloud/datum-ui/logs/fixtures` has `createEventsFixtureClient()` and `createAuditLogsFixtureClient()`: in-memory clients shaped like the real responses that honour filters, ranges, continue tokens and facets. The events one streams a new event every few seconds (`liveEveryMs`) and `emit(event)` pushes one on demand. Both take `scenario: 'empty' | 'forbidden' | 'error' | 'slow' | 'pending'`. `createEventFixtures()` and `createAuditLogFixtures()` are the data on their own.
