# Activity

Activity feeds: the human-readable change history the Activity API (`activity.miloapis.com/v1alpha1`) serves. It ships compound components for a full page, a panel and a one-line summary, and under them a transport interface, an HTTP client for it, a headless `useActivityFeed` hook that handles paging, live updates and "N new" holding, URL state, and the pure helpers behind all of it.

Unlike `logs`, where the host does all the fetching, activity comes with its own data hook. A live feed has to merge a watch stream with paged results, fill the gap between query and watch, drop late-published items, hold arrivals while the reader is scrolled down, and filter streamed items with exactly the semantics the server uses. That is easy to get subtly wrong, so it lives here once. There is no dependency on react-query or any host SDK.

```tsx
import { createActivityHttpClient, useActivityFeed } from '@datum-cloud/datum-ui/activity'

const client = createActivityHttpClient({ baseUrl: '/api/proxy' })

function ProjectActivity({ projectId }: { projectId: string }) {
  const feed = useActivityFeed({
    client,
    scope: { type: 'project', projectId },
    filters: { changeSource: 'human' },
    timeRange: { start: 'now-7d' },
    live: true,
  })
  // feed.activities, feed.isLoading, feed.loadMore(), feed.pendingCount, ...
}
```

## Components

`Activity.Root` takes a `client` and a `scope` (and optionally a `resource`), runs `useActivityFeed` and holds the view state. Every other part reads from it, so compose whichever you need inside it. There are three standard compositions.

**Full page.** Toolbar, feed and the detail sheet:

```tsx
import { Activity, createActivityHttpClient } from '@datum-cloud/datum-ui/activity'

const client = createActivityHttpClient({ baseUrl: '/api/proxy' })

<Activity.Root client={client} scope={{ type: 'project', projectId }} defaultLive>
  <Activity.Explorer />
</Activity.Root>
```

Give the Explorer a height (or let it grow with the page); the feed scrolls inside it when bounded.

**Panel.** A short list for a resource page or a home column. `limit` counts visible rows (after folding repeats) and turns paging off; lower Root's `pageSize` to match so it doesn't fetch more than it shows. The "View all" footer is a prop or a child:

```tsx
<Activity.Root client={client} scope={scope} resource={{ uid }} pageSize={10}>
  <Card size="sm">
    <CardHeader>
      <CardTitle>Recent activity</CardTitle>
      <CardAction><Activity.LiveStatus /></CardAction>
    </CardHeader>
    <CardContent>
      <Activity.Feed density="compact" limit={5} viewAll={{ href: '../activity' }} />
      {/* or: <Activity.Feed …><Activity.ViewAll href="../activity" /></Activity.Feed> */}
    </CardContent>
  </Card>
  <Activity.Detail />
</Activity.Root>
```

**One line.** "Updated by Alice Nguyen · 3m ago" for a resource header, linking to the filtered feed:

```tsx
<Activity.Root client={client} scope={scope} resource={{ uid }} pageSize={1}>
  <Activity.Summary href={`../activity?names=${name}`} />
</Activity.Root>
```

Without an `href` or `onClick`, and with `Activity.Detail` mounted, the line opens the detail instead.

Rows (and the summary line) open `Activity.Detail` when one is mounted inside the same Root, and call `onItemClick` when given; with neither they are plain, non-interactive rows. Likewise the rows' "Only this" / "Exclude" menu appears only while filter controls are on screen.

### How it looks

The design is deliberately quiet: near-monochrome, one line per row, emphasis by weight rather than chips, colour only where it means something (the live dot, an error).

- **Rows** are one sentence. The actor and the resource name are in medium weight; the verb, the kind ("HTTPProxy") and connecting words are muted. It truncates with an ellipsis; the full text is the row's title. The time sits at the right edge as "3m", "2h", "6d", then a short date ("12 Nov") after a week, with the exact local time and UTC on hover. A change that didn't come through the console gets a faint "via CLI" / "via Terraform" before the time on rows wide enough to fit it; the full interface is in the detail.
- **Actor marks** are 20px: people get their avatar (initials as the fallback); Datum staff, service accounts and automation each get one glyph from the same set, with no coloured disc. Staff are always "Datum Support", and "Staff access" is disclosed in the mark's tooltip, to screen readers, and in the detail.
- **Day headers** are small and muted: Today, Yesterday, 12 Nov. A feed that has loaded its last page ends with "End of activity".
- **Compact rows** (`density="compact"`) hang off a thin rail with 14px glyphs (16px avatars), put the time inline after the sentence ("· 3m") and merge every run of similar events, not only system ones.

### System activity is hidden by default

Controllers and service accounts produce most of the volume and are rarely what a reader wants, so Root's default filters are `DEFAULT_ACTIVITY_FILTERS` (`{ changeSource: 'human' }`). It shows as a removable "Hide system activity" chip, and can be switched back on from the Filter menu. To show everything by default pass `defaultFilters={{}}`; to enforce a source, use `lockedFilters`. `useActivityUrlState()` uses the same default, so the default stays out of the URL and showing system activity is written as `source=all`. `parseActivityUrlState` / `writeActivityUrlState` take no default of their own: pass `defaultFilters: DEFAULT_ACTIVITY_FILTERS` to match.

### Parts

| Part                            | What it is                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Root`                          | Runs the feed and holds state. `client`, `scope`, `resource`, `extra` (raw CEL), `lockedFilters` (always applied, controls hidden), `pageSize`, `collapse`, `resolveLink`, `linkComponent`, `feed`. Controllable: `filters`, `timeRange`, `groupByResource`, `selectedName`, `live`, each with `default…` and `on…Change`.                                                |
| `Explorer`                      | `Toolbar` + `Feed` + `Detail`. Props: `controls`, `rawObject`, `feed` (props passed to the feed).                                                                                                                                                                                                                                                                         |
| `Toolbar`                       | One row: search, a single Filter button, then the live indicator, the time range and a display options menu at the right. A second row of chips appears only while something is filtered. Each piece can be turned off (`search`, `timeRange`, `displayOptions`, `liveToggle`); `children` go after the Filter button.                                                    |
| `Search`                        | Full-text search; writes `filters.search` after a 300ms pause. Escape clears.                                                                                                                                                                                                                                                                                             |
| `Filters`                       | The Filter button. Its menu lists Action, Resource type, Actor and Interface; picking one shows its values with Include / Exclude and counts. "Hide system activity" sits beneath them. `controls` picks which attributes and in what order. Options come from `client.facets`, or from the loaded rows when the client has none.                                         |
| `ActiveFilters`                 | Removable chips, one per value ("Actor Alice Nguyen", "Resource type is not Secret", "Hide system activity"), then "Clear filters", which removes all of them including the default.                                                                                                                                                                                      |
| `TimeRange`                     | A dropdown of relative presets (last hour to last 30 days). A custom range set by the host or a link shows as its label.                                                                                                                                                                                                                                                  |
| `DisplayOptions`, `GroupToggle` | The display menu (an icon button) holding "Group by resource"; and the same toggle as a quiet button for custom toolbars.                                                                                                                                                                                                                                                 |
| `LiveToggle`, `LiveStatus`      | A dot and "Live" that pauses on click ("Paused", click to resume), disabled with the reason where live can't work; and the stream's state as passive text for a heading.                                                                                                                                                                                                  |
| `Feed`                          | The list: day sections, resource groups, folded runs ("+N similar"), paging, live arrivals and the loading / empty / restricted / error states. Props: `density` (`comfortable` / `compact`), `limit`, `dayHeaders`, `paging` (`infinite` / `button` / `none`), `collapse`, `actor`, `verb`, `via`, `timestamp`, `filterActions`, `onItemClick`, `viewAll`, `emptyState`. |
| `Item`                          | One row, for hosts rendering their own list. Memoised; pass a stable `onOpen`.                                                                                                                                                                                                                                                                                            |
| `Actor`                         | The actor's mark, with an optional name.                                                                                                                                                                                                                                                                                                                                  |
| `ViewAll`                       | "View all activity →" as a quiet text link (`href`) or button (`onClick`).                                                                                                                                                                                                                                                                                                |
| `Summary`                       | "Updated by Alice Nguyen · 3m ago" from the latest activity, with an optional 16px mark. `href` or `onClick` makes it lead to the filtered feed.                                                                                                                                                                                                                          |
| `Detail`, `DetailContent`       | The open activity in a right-hand sheet: the sentence as the title, the actor and exact time beneath, then Actor, Resource, Interface and Source as compact key/values, Changes, Related and (opt-in) the raw object. `DetailContent` is the body alone. With filters on screen, a ⋯ menu beside the actor and resource filters by them.                                  |
| `Changes`                       | A Field / Before / After table. Field labels are humanised from the path's leaf; the raw path isn't shown. Old values are muted and struck through; long values truncate with More.                                                                                                                                                                                       |
| `RawObject`                     | The Activity as JSON. Staff only; see below.                                                                                                                                                                                                                                                                                                                              |

`collapse` folds runs of repeated events (same actor, same resource, within 15 minutes) behind "+N similar". Left unset, comfortable feeds fold system changes only (`system`) and compact feeds fold everything (`all`); set it on Root or on a Feed to choose (`none` turns it off). A verb label is off by default (`<Activity.Feed verb />` turns it on); the sentence already says what happened. Every part takes a `className`, and each renders a `data-slot` attribute for targeting.

`useActivity()` returns Root's state and feed, for custom parts.

### Links

Resource mentions in summaries and the detail are plain text until you resolve them. `resolveLink` gets the resource, the summary link (when the mention came from the summary) and the activity, and returns where it goes:

```tsx
import { Link } from 'react-router'

<Activity.Root
  client={client}
  scope={scope}
  resolveLink={({ resource }) => {
    if (resource.kind === 'HTTPProxy')
      return { href: `/projects/${projectId}/proxies/${resource.name}` }
    return null // plain text
  }}
  linkComponent={Link}
>
```

- `{ href }` renders an anchor, through `linkComponent` when set. The component receives both `href` and `to`, so React Router's `Link` and Next's `Link` both work.
- `{ href, onClick }` keeps the anchor (so new-tab still works) and lets you route in `onClick`.
- `{ onClick }` renders a button.
- `null` or `undefined` renders the mention as text.

Hrefs are checked before rendering: only `http:`, `https:`, protocol-relative, root-relative and relative URLs become links. Anything else (`javascript:`, `data:`, …) renders as plain text, and an unsafe `ViewAll` href renders nothing.

People are never linked by default: a User mention shows the person's display name with their verified email in a tooltip. Display names are self-asserted, so they are always rendered as plain text and capped in length.

### Raw object (staff only)

`Activity.RawObject` shows the full Activity as JSON, collapsed until asked for, with a copy button. It exists for staff and provider tools. `Activity.Explorer` and `Activity.Detail` never render it unless you opt in:

```tsx
<Activity.Detail rawObject />
<Activity.Explorer rawObject />
```

Leave it off on customer pages. `Activity.RawObject` can also be placed on its own; it shows the open activity, or the one you pass.

### URL state

Spread `useActivityUrlState()` onto Root, as with logs. It supplies `filters` (search included, as `filters.search`), `timeRange`, `groupByResource` and `selectedName` with their change handlers, so a refresh or a shared link reopens the same view, including an open detail outside the loaded pages (Root looks it up by name):

```tsx
const view = useActivityUrlState()

<Activity.Root client={client} scope={scope} {...view}>
  <Activity.Explorer />
</Activity.Root>
```

Pass `{ searchParams, setSearchParams }` from your router as described under [URL state](#url-state-1). Live isn't in the URL; control it with `live` / `onLiveChange` or leave it to `defaultLive`.

### Your own feed

Root runs `useActivityFeed` itself. If you already call the hook (to share its result elsewhere on the page, say), pass the result as `feed` and Root uses it instead of fetching. Give the hook the same `filters`, `timeRange` and `live` that Root holds, by controlling them on both, or the controls won't affect it. Arrivals then insert immediately unless you pass `holdNew` to the hook yourself. A `client` is still useful alongside `feed`: Root uses it for filter options and for looking up a shared link's activity.

### Long feeds

Paging is unbounded: every loaded page stays mounted, and there is no virtualisation. A page view that scrolls through thousands of activities mounts thousands of rows. Rows are memoised, and grouping only reruns when the rows change, so this is fine for typical use; give very long views a narrower time range or filters.

### Motion and accessibility

Motion is limited to transform and opacity, ease-out, about 200ms: a live arrival fades in with a 4px drop and a tint that fades away, revealed similar rows fade in, the live dot pulses once per batch. While a new query loads, the previous rows stay put under a hairline of progress rather than dimming. Under `prefers-reduced-motion` nothing moves (fades remain). The "N new" pill scrolls smoothly on click and jumps when used from the keyboard.

Each day section is a `role="feed"` (busy while a page loads), each row an `<article>` with its position in the set; Page Up / Page Down move between rows. A row opens through a full-size button behind its content (named "Show details: <summary>"), so links inside it stay separate focus stops. The "N new" pill moves focus to the row that becomes the top of the list. New arrivals are announced in a polite live region, at most once every 10 seconds.

## Transport: `ActivityClient`

Every request goes through an `ActivityClient`. The feed never builds URLs itself, so a host can swap the transport for a proxy, a mock or a test double.

```ts
interface ActivityClient {
  list: (request: ActivityListRequest, options: { signal: AbortSignal }) => Promise<ActivityListResult>
  watch?: (request: ActivityWatchRequest, options: { signal: AbortSignal }) => AsyncIterable<ActivityWatchEvent>
  facets?: (request: ActivityFacetsRequest, options: { signal: AbortSignal }) => Promise<ActivityFacetsResult>
}
```

`list` returns one page (`{ items, continue? }`, newest first) for a scope, CEL filter, search, time range and limit. `watch` streams new activities; leave it out and the feed simply has no live mode. `facets` returns distinct values with counts for filter options. Errors with a numeric `status` (such as `ActivityApiError`) are treated as HTTP errors: 4xx are never retried, and 401/403 stop the live stream.

### `createActivityHttpClient`

Most hosts only need this:

```ts
// Portal plugin: through the portal's Milo proxy.
const client = createActivityHttpClient({ baseUrl: '/api/proxy' })

// Elsewhere: an absolute origin, its own fetch, rotating auth.
const client = createActivityHttpClient({
  baseUrl: 'https://api.example.com',
  fetch: authedFetch,
  headers: async () => ({ Authorization: `Bearer ${await getToken()}` }),
})
```

It appends the scope's control-plane path (`activityScopePath`) and the API path to `baseUrl`:

| Scope                            | Path                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------ |
| `{ type: 'project', projectId }` | `/apis/resourcemanager.miloapis.com/v1alpha1/projects/{id}/control-plane`      |
| `{ type: 'org', orgId }`         | `/apis/resourcemanager.miloapis.com/v1alpha1/organizations/{id}/control-plane` |
| `{ type: 'user', userId }`       | `/apis/iam.miloapis.com/v1alpha1/users/{id}/control-plane`                     |
| `{ type: 'platform' }`           | the API root itself                                                            |

Then `list` posts an `ActivityQuery`, `facets` posts an `ActivityFacetQuery`, and `watch` reads `GET …/activities?watch=true` as newline-delimited JSON. Pass `scopePath` if your gateway lays scopes out differently. Non-2xx responses throw `ActivityApiError` with the server's `message`; `isActivityForbidden(error)` tells a restricted scope from an outage.

Create the client once, at module scope or in a `useMemo`. The feed reads the latest client on each request, but a new client identity alone doesn't trigger a refetch.

Scopes are not hierarchical: an org feed does not include its projects' activity. Query each scope directly.

## `useActivityFeed`

```ts
const feed = useActivityFeed({
  client,
  scope,
  resource,     // optional: one resource, or a family by name prefix
  filters,      // ActivityFilters: changeSource, verbs, kinds, actors, names, interfaces, exclude
  search,       // full-text, server-side; overrides filters.search
  extra,        // optional raw CEL, ANDed
  timeRange,    // default { start: 'now-7d' }
  pageSize,     // default 30
  paginate,     // default true
  live,         // default false
  holdNew,      // boolean | () => boolean
  enabled,      // default true
})
```

It returns:

| Field                                                    | Meaning                                                                                                                                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activities`                                             | What to show: fetched pages plus streamed items, newest first, de-duplicated, inside the time range, minus deleted and held items.                                                                                     |
| `isLoading`                                              | First load, nothing to show. Draw skeletons.                                                                                                                                                                           |
| `isFetching`                                             | A first-page request is in flight (initial load, input change, `refresh`). Earlier rows stay in `activities`, so keep them and show progress rather than swapping to skeletons. Gap-fills and `loadMore` don't set it. |
| `error`                                                  | The current query's first page failed. A failed `refresh` keeps its rows; a new query that fails has none.                                                                                                             |
| `hasMore`, `loadMore`, `isFetchingMore`, `loadMoreError` | Paging. After a failure, the next `loadMore` retries the page; a second failure, or an expired continue token (410, or the API's continue-token error), starts over from page one.                                     |
| `refresh`                                                | Refetch from the first page, keeping the rows until it lands.                                                                                                                                                          |
| `pendingCount`, `showPending`                            | Live arrivals held back by `holdNew`, and a function that shows them (it returns the id of the newest, for focus).                                                                                                     |
| `freshIds`                                               | Ids that just appeared, with a stagger index, for an enter animation. Cleared after about 1.5s.                                                                                                                        |
| `arrivals`                                               | Increments on each batch of arrivals, e.g. to pulse a live dot.                                                                                                                                                        |
| `announcement`                                           | Polite live-region text ("3 new activities"), at most one per 10 seconds.                                                                                                                                              |
| `liveStatus`, `liveError`                                | `off`, `connecting`, `live`, `reconnecting`, `error` or `unavailable` (the server refused the watch).                                                                                                                  |
| `queryKey`, `cel`                                        | The query's serialised identity and the CEL filter sent to the server.                                                                                                                                                 |

Inputs are keyed by content (scope, CEL, search, range, page size), so inline objects are fine and won't cause refetch loops. Changing any of them aborts the in-flight request and restarts the live stream. Unmounting aborts everything. Transient (non-4xx) failures are retried twice with backoff; set `retry` to change that.

### Live updates

Live mode needs `live: true`, a client with `watch`, and an open-ended range (no `end`, or `end: 'now'`). It starts once the first page has loaded and keeps running through a failed refresh. It is always off for user scope, because activities are published under their project or org, so a user-scoped watch never matches.

- **Connecting.** A 2xx watch response counts as connected; the server sends nothing until an activity arrives. Proxies close idle streams (the portal's after about 12 seconds), and a clean close reconnects quietly without leaving `live`. Real errors back off exponentially, up to eight attempts, then `error`. 401/403 stops at `unavailable`.
- **Gaps.** A watch starts at "now", with no replay. Each (re)connect passes back the last resourceVersion and fetches the first page of the same query, merging anything that landed between the query and the watch. A gap-fill response that arrives after the query changed is dropped, so one filter's items never leak into the next.
- **Filtering.** The server ignores CEL for watches (milo-os/activity#262), and only `spec.changeSource` works as a field selector, so every streamed item is re-checked with `matchActivity`, the client-side twin of `buildActivityCel`. Items only the server can judge (a raw `extra` filter or a search) trigger a debounced first-page fetch instead of being inserted.
- **Late items.** The stream is in publish order, not event time. Anything the processor re-publishes late (replays, retries, catch-up), or that reached storage after the list ran, arrives with its original, older timestamp. An arrival newer than the top row is shown at the top (or held behind "N new"). One older than the top row but inside the loaded window (newer than the oldest loaded row, or anywhere once there are no more pages) is inserted in its time position at once, without the pill, since it doesn't move what's above the reader. Anything older than the loaded window is dropped; paging brings it. Streamed items outside the time range never match, and the merged list is filtered by the range again.
- **Resuming.** A reconnect passes back the last resourceVersion. If the server rejects it (410 Gone, or another 4xx), the feed drops it and resumes from "now", relying on the gap-fill.
- **Refetches.** Streamed items are kept beside the fetched pages, not written into them, so a refetch that doesn't have them yet (they haven't reached storage) can't drop them.

### "N new" holding

Inserting rows above a reader who has scrolled down moves what they are reading. Use `holdNew` to hold arrivals instead:

```tsx
// Boolean: held items appear when it turns false.
const feed = useActivityFeed({ client, scope, live: true, holdNew: !topOfListVisible })

// Function: checked at the moment an item arrives, so it's right even when
// IntersectionObserver callbacks lag (background tabs throttle them).
const feed = useActivityFeed({ client, scope, live: true, holdNew: () => !isTopVisible() })

{feed.pendingCount > 0 && (
  <button onClick={() => { feed.showPending(); scrollToTop() }}>
    {newActivitiesLabel(feed.pendingCount)}
  </button>
)}
<span className="sr-only" role="status" aria-live="polite">{feed.announcement}</span>
```

With the function form, call `showPending()` when the reader scrolls back to the top. `pendingCount` only counts held items that are still in the list, so a deletion or a refetch can't leave a stale count behind.

### Facets, a single activity, and the clock

`useActivityFacets({ client, scope, fields, lockedFilters, timeRange })` fetches filter options through `client.facets`. Pass only the feed's fixed filters, not the user's own selections, so options don't vanish as they're picked. `ACTIVITY_FACET_PATHS` has the field paths. `spec.interface.type` is newer than some deployed backends; request it separately and hide that filter if it errors.

`useActivityByName({ client, scope, name, enabled })` loads one activity for a detail opened from a shared link when it isn't in `activities`. Storage has no GET, so it searches back in 30-day windows (`findActivityByName`) and returns `null` when nothing turns up in 90 days.

`useActivityClock()` returns the current time, refreshed every 30 seconds by one shared interval, for relative timestamps.

## URL state

`useActivityUrlState()` keeps the filters, time range, group-by-resource toggle and open detail in the query string, so a refresh, the back button or a shared link reopens the same view. It mirrors `useLogsUrlState`:

```tsx
import { useActivityFeed, useActivityUrlState } from '@datum-cloud/datum-ui/activity'

const view = useActivityUrlState()
const feed = useActivityFeed({ client, scope, filters: view.filters, timeRange: view.timeRange })

view.onFiltersChange(f => applyActivityFilterAction(f, 'exclude', 'actors', 'bot@acme.dev'))
view.onSelectedNameChange(activity.metadata.name)
```

With no arguments it reads and writes `window.location` through the History API, which suits plain pages and Next.js App Router. If a client router owns the URL (React Router, TanStack Router), pass its search params. Writing `window.history` behind the router's back leaves its location stale, and its next navigation can drop these params:

```tsx
const [searchParams, setSearchParams] = useSearchParams()
const view = useActivityUrlState({ searchParams, setSearchParams })
```

The URL looks like `?q=tls&source=human&kinds=Secret&not_actors=bot%40acme.dev&interface=cli&from=now-24h&group=1&activity=act-007`. Time bounds are written as given, relative or RFC3339. Defaults are left out, params the app owns are kept, and malformed values (unknown verbs, sources, interfaces, unparseable times, overlong values) are dropped so an old or hand-edited link still opens. A list cleared from a non-empty default is written as an empty value (`kinds=`) so the clear survives a reload.

The hook's `defaultFilters` default to `DEFAULT_ACTIVITY_FILTERS` (system activity hidden), like Root's; pass `defaultFilters: {}` to show everything by default. `onFiltersChange` accepts a value or an updater function. Changes replace the current history entry; pass `history: 'push'` to add one per change. Pass `prefix: 'activity.'` when two feeds share a page or a key clashes with the app's, and `defaultFilters`, `defaultTimeRange` (default `now-7d`) or `defaultGroupByResource` for the page's defaults. Inline defaults are fine; the hook compares them by content. `parseActivityUrlState` and `writeActivityUrlState` are the same conversion without React.

## Pure helpers

The helpers a host needs to fetch or render on its own are exported, so it gets the same behaviour as the hook and components. The live store, gap-fill and announcer the hook uses internally are not.

**Queries and filtering.** `buildActivityCel({ resource, filters, extra })` builds the server filter; `matchActivity(activity, { resource, filters, extra, timeRange })` is its client-side twin and returns `match`, `no-match` or `unknown` (search or raw CEL apply, ask the server). `activityWatchFieldSelector`, `mergeActivityFilters` (locked values win; exclusions merge per field, so locked ones are always present and the user's are added), `applyActivityFilterAction` ("Only this" / "Exclude"), `activityFilterCount` and `celString` (a safely escaped CEL literal) round it out. A resource filter by `uid` also matches activities that merely reference the resource (`spec.relatedUIDs`) unless `includeRelated: false`.

**Live merging.** `mergeStreamed` (streamed items into fetched pages, each in its time position), `flattenActivityPages`, `activityIdentity` and `newActivitiesLabel`.

**Summaries and actors.** `summarySegments(activity)` splits a summary into text and link segments using `spec.links`. Display names are substituted only on User link spans (never by free-text replacement) and keep the verified email as `marker` for a tooltip; `cleanDisplayName` strips control and bidi characters and caps self-asserted names. `actorLabel`, `actorSecondary`, `actorInitials`, `actorKind` (person, staff, service account, system), `actorTypeLabel` and `STAFF_DISCLOSURE` cover the actor. Datum staff are always labelled `STAFF_DISPLAY_NAME` ("Datum Support"), whatever the record's actor name says, and in a staff activity the actor's mention in the summary is plain "Datum Support" with no email or display name (`segment.staff`). Their identities are kept out of filter options and "Only this" / "Exclude" too.

**Verbs, interfaces, changes.** Activities have no verb field. `detectVerb(summary)` finds the first past-tense verb word for a badge (`VERB_LABELS`, `VERB_BADGE_TYPE`), and filtering by verb uses the same tokenizer client-side and an equivalent CEL expression server-side. `interfaceLabel(spec.interface)` gives "via CLI · datumctl"; the interface is client-reported, so show `INTERFACE_DISCLAIMER` nearby. `changeLabel('spec.rules[0].matches[0].path.value')` gives "Path".

**Grouping.** `groupByDay`, `groupByResource` and `groupByDayAndResource` make Today / Yesterday / `12 Nov` sections. `collapseRuns(activities, 'system')` folds repeated events by the same actor on the same resource within 15 minutes into one row with "+N similar"; the run's key stays stable when a live arrival becomes its head. `limitByRows` limits by visible rows rather than activities. `resourceMetaParts` and `resourceTitle` never produce blank segments.

**Time ranges.** `ACTIVITY_TIME_PRESETS` (last hour, 24 hours, 7 days, 30 days) map to relative API bounds, so a range stays "the last 24 hours" instead of freezing when it was picked. `ACTIVITY_PICKER_PRESETS` is the same list for `DateTimeRangePicker`, with `activityTimeRangeToPicker` / `activityTimeRangeFromPicker` to convert. `activityTimeRangeLabel`, `isOpenEndedTimeRange`, `resolveActivityTimeBound` and `inTimeRange` (with a minute of clock-skew slack) do the rest. The feed re-checks a relative start on a 30-second clock, so rows drop off as they age out of "the last hour".

**URL state.** `parseActivityUrlState`, `writeActivityUrlState` and `ACTIVITY_URL_KEYS`, as described under [URL state](#url-state-1).

## Fixtures

`@datum-cloud/datum-ui/activity/fixtures` has a week of realistic activities (`activityFixtures`, or `createActivityFixtures(now)`) and `createActivityFixtureClient()`, an in-memory `ActivityClient` that honours filters, search, ranges and paging, serves facets, and streams a new activity every few seconds. `emit(activity)` pushes one on demand, and `scenario: 'empty' | 'forbidden' | 'error' | 'slow'` covers the other states. `evaluateActivityCel` is the small CEL evaluator behind it, handy for checking client/server filter parity in tests.

```ts
import { createActivityFixtureClient } from '@datum-cloud/datum-ui/activity/fixtures'

const client = createActivityFixtureClient({ liveEveryMs: 5_000 })
```
