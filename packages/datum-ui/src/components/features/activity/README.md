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

**Full page.** Toolbar and feed in one centred column, with each row's details opening in place:

```tsx
import { Activity, createActivityHttpClient } from '@datum-cloud/datum-ui/activity'

const client = createActivityHttpClient({ baseUrl: '/api/proxy' })

<Activity.Root client={client} scope={{ type: 'project', projectId }} defaultLive>
  <Activity.Explorer />
</Activity.Root>
```

Give the Explorer a height (or let it grow with the page); the feed scrolls inside it when bounded. It is a centred column, `max-w-5xl` wide, so on a wide screen the time stays near its sentence; pass a `className` (`max-w-none`, `max-w-3xl`) to change that. Rows open their details in place; `<Activity.Explorer detail="sheet" />` opens them in the right-hand sheet instead.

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

A feed's rows open their details in place with `<Activity.Feed detail="inline" />` (what the Explorer does). Otherwise rows (and the summary line) open `Activity.Detail` when one is mounted inside the same Root, and call `onItemClick` when given; with neither they are plain, non-interactive rows. Likewise the rows' "Only this" / "Exclude" menu appears only while filter controls are on screen.

### How it looks

The design is deliberately quiet: near-monochrome, emphasis by weight rather than chips, colour only where it means something (the live dot, an error). The page layout takes after Vercel's team activity page.

- **Rows** are one sentence. The actor and the resource names are in medium weight (the activity's own resource and any the summary links to, each matched as a whole name); the verb, the kind ("HTTPProxy") and connecting words are muted. A long sentence wraps onto a second line, and the time stays beside the first; on a narrow feed (under 32rem, measured on the feed itself, not the window) the time and the interface tag move under the sentence so it gets the full width. A change that didn't come through the console gets a quiet tag beside the time: the interface's glyph and short name ("CLI", "API", "MCP", "Terraform"), with the client on hover; the full interface is in the details.
- **Actor marks** are a 28px column, every mark a circle, so the left edge lines up: people get their avatar (initials as the fallback); automation gets the Datum mark on a filled circle, since it is the platform acting; service accounts a key on a tinted circle. Automation is "Datum" by default. With `showSystemDetails`, a controller is named by the last part of its name ("instance-controller" for `compute.datumapis.com/instance-controller`), and the full name is in the mark's tooltip and the details. The interface (CLI, API, Terraform, MCP; nothing for the console) is a small badge on the mark's corner, with a label and tooltip.
- **Threads.** Consecutive changes by the same actor through the same interface, within a day, read as one block: a header with the mark and "**Ben Ortiz** via CLI" (plus "in **acme-web**" when the feed's rows belong to more than one tenant), then the events beneath it on a thin rail, without the mark. A row whose sentence opens with the actor drops the name and starts with a capital ("Deleted Secret tls-cert"; the name stays for screen readers); any other sentence is shown whole. A thread shows four rows, then "Show N more". "+N similar" still folds repeats inside a thread. One change on its own stays an ordinary row. `<Activity.Feed threads={false} />` turns threads off.
- **Details** open in place. A row that can be opened has a chevron beside the time (not on a narrow feed, where the whole row is the target and the chevron would only take width); clicking the row (or Enter / Space on it) shows its details beneath it: the exact time with its zone, the actor, the interface and client, the resource, where the record came from and its id with a copy button, then the Field / Before / After table when fields changed, and the raw object when `rawObject` is on. One row is open at a time, and it is the same `selectedName` state the sheet uses, so `useActivityUrlState` still restores it. An open activity that isn't among the rows (a shared link to something older, or one a filter just removed) is shown on its own above the list.
- **Day headers** are headings in the foreground colour: Today, Yesterday, 12 Nov. Under Today the time is relative ("5m", "2h"); under earlier days it is the time of day ("14:32"), since the header gives the date. The exact local time and UTC are on hover. A feed that has loaded its last page ends with "End of activity". Headers stick to the top of the feed while it scrolls and paint `--activity-surface`, which defaults to the page background; set it where the feed sits on another surface, for example `[--activity-surface:var(--card)]` on a card.
- **Compact rows** (`density="compact"`) are for panels: one truncating line, hung off a thin rail with 14px glyphs (16px avatars), the time inline after the sentence ("· 3m"), every run of similar events merged, no threads, and details in the sheet.

### Loading

Every wait has a state, and none of them moves the page when it ends.

- **First load.** `Activity.Feed` shows placeholders shaped like what replaces them: for a page, a day header, rows with a 28px mark, a line and a time, and one thread; for a compact feed, compact rows, as many as its `limit`, so a card keeps its height. `Activity.Summary` holds one line. Nothing is drawn for the first 180ms (`ACTIVITY_SKELETON_DELAY_MS`), so a quick answer never flashes a skeleton; the space is reserved from the start.
- **A new query** (filter, search or time range). The rows on screen stay, dimmed, under a hairline of progress, and swap when the new page lands. Both wait 150ms before appearing. Only a list with no rows shows placeholders.
- **The next page.** A small "Loading more" at the end of the list, in the space "End of activity" will take.
- **A linked activity** that is not among the rows is looked up by name; one placeholder row holds its place above the list (the sheet shows its own placeholder).
- **Filter values** read "Loading…" until the facets arrive, and the Action field is usable at once. The toolbar never locks.
- **Live.** The indicator reads "Connecting" or "Reconnecting", its dot pulsing slowly.

The feed region is `aria-busy` while any of these is in flight, screen readers hear "Loading activity" (the blocks themselves are hidden from them), and under `prefers-reduced-motion` the blocks are still. `useActivityFeed` reports the same states to a custom UI: `isLoading`, `isStale`, `isFetching`, `isFetchingMore`.

### System activity is hidden by default

Controllers and service accounts produce most of the volume and are rarely what a reader wants, so Root's default filters are `DEFAULT_ACTIVITY_FILTERS` (`{ changeSource: 'human' }`). It shows as a removable "Hide system activity" chip, and "Show system activity" in the display options menu turns it off and back on. ("System only" can be set by the host, through `filters` or `lockedFilters`, but never from the UI.) To show everything by default pass `defaultFilters={{}}`; to enforce a source, use `lockedFilters`. `useActivityUrlState()` uses the same default, so the default stays out of the URL and showing system activity is written as `source=all`. `parseActivityUrlState` / `writeActivityUrlState` take no default of their own: pass `defaultFilters: DEFAULT_ACTIVITY_FILTERS` to match.

### The Filter button

`Activity.Filters` is the rule editor from `@datum-cloud/datum-ui/filter-builder`, set up for what an activity query can express: every rule is joined by "and" (there is no "or" picker) and every field is a list of values. `ActivityFilters` is still the state. The rows are a view over it, so `filters` / `defaultFilters` / `onFiltersChange`, `lockedFilters`, `useActivityUrlState`, the chips and the rows' "Only this" / "Exclude" all work as before:

| Row                                   | `ActivityFilters`                       |
| ------------------------------------- | --------------------------------------- |
| Resource type · is any of · Secret    | `kinds: ['Secret']`                     |
| Actor · is none of · bot@acme.dev     | `exclude: { actors: ['bot@acme.dev'] }` |
| Action · is any of · Created, Deleted | `verbs: ['create', 'delete']`           |

Two rows on the same field and operator are one list: their values merge, and the editor reopens with a single row. A row with no values yet filters nothing and is dropped when the editor closes. The × beside the button removes the rows only; the search text, the system activity switch and a resource name picked from a row's menu stay, and "Clear filters" after the chips removes everything.

Resource names are not a field, because there is no list of names to pick from (the Activity API has no facet for them). Filter by a name from a row's "Only this" / "Exclude" menu; it shows as a chip.

### Parts

| Part                            | What it is                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Root`                          | Runs the feed and holds state. `client`, `scope`, `resource`, `extra` (raw CEL), `lockedFilters` (always applied, controls hidden), `pageSize`, `collapse`, `resolveLink`, `linkComponent`, `currentUser`, `showSystemDetails`, `feed`. Controllable: `filters`, `timeRange`, `groupByResource`, `selectedName`, `live`, each with `default…` and `on…Change`.            |
| `Explorer`                      | `Toolbar` + `Feed` in a centred `max-w-5xl` column (override with `className`). Props: `controls`, `detail` (`inline`, the default, or `sheet`), `rawObject`, `feed` (props passed to the feed).                                                                                                                                                                          |
| `Toolbar`                       | One row (36px controls): search, the Filter button, then the live indicator, the time range and a display options menu at the right. A second row of chips appears only while something is filtered. Each piece can be turned off (`search`, `timeRange`, `displayOptions`, `liveToggle`); `children` go after the Filter button. `controls` picks its fields.            |
| `Search`                        | Full-text search; writes `filters.search` after a 300ms pause. Escape clears.                                                                                                                                                                                                                                                                                             |
| `Filters`                       | The Filter button: rows reading `Where [Actor] [is any of] [Alice, Ben]`, joined by "and", over Action, Resource type, Actor and Interface, with a count on the button and a × that removes the rows. `controls` picks the fields and their order; locked ones are left out. Values and counts come from `client.facets`, or from the loaded rows. See the section above. |
| `ActiveFilters`                 | Removable chips, one per value ("Actor Alice Nguyen", "Resource type is not Secret", "Hide system activity"), then "Clear filters", which removes all of them including the default.                                                                                                                                                                                      |
| `TimeRange`                     | A dropdown of relative presets (last hour to last 30 days). A custom range set by the host or a link shows as its label.                                                                                                                                                                                                                                                  |
| `DisplayOptions`, `GroupToggle` | The display menu (an icon button) holding "Group by resource" and "Show system activity" (left out with `systemActivity={false}`, or while the change source is locked); and the grouping toggle as a quiet button for custom toolbars.                                                                                                                                   |
| `LiveToggle`, `LiveStatus`      | A dot and "Live" that pauses on click ("Paused", click to resume); and the stream's state as passive text for a heading. Both render nothing where live can't work (a closed time range, user scope, no `watch`) or once the server refuses the stream.                                                                                                                   |
| `Feed`                          | The list: day sections, threads, folded runs ("+N similar"), paging, live arrivals and the loading / empty / restricted / error states. Props: `density`, `limit`, `dayHeaders`, `paging`, `collapse`, `threads`, `detail` (`sheet` or `inline`), `rawObject`, `actor`, `verb`, `via`, `timestamp`, `filterActions`, `onItemClick`, `viewAll`, `emptyState`.              |
| `Item`                          | One row, for hosts rendering their own list. Memoised; pass a stable `onOpen`. `threaded` is the form under a thread header; `expandable` adds the chevron.                                                                                                                                                                                                               |
| `Actor`                         | The actor's mark, with an optional name. `size`: `lg` (28px circle, feed rows), `md` (20px), `sm` (16px). `interfaceBadge` overlays the interface on its corner.                                                                                                                                                                                                          |
| `ViewAll`                       | "View all activity →" as a quiet text link (`href`) or button (`onClick`).                                                                                                                                                                                                                                                                                                |
| `Summary`                       | "Updated by Alice Nguyen · 3m ago" from the latest activity, with an optional 16px mark. `href` or `onClick` makes it lead to the filtered feed.                                                                                                                                                                                                                          |
| `Detail`, `DetailContent`       | The open activity in a right-hand sheet: the sentence as the title, the actor and exact time beneath, then Actor, Resource, Interface and Source as compact key/values, Changes, Related and (opt-in) the raw object. `DetailContent` is the body alone. With filters on screen, a ⋯ menu beside the actor and resource filters by them.                                  |
| `InlineDetail`                  | The same facts as a compact block for showing in place: what a feed with `detail="inline"` renders beneath the open row. Takes an `activity`.                                                                                                                                                                                                                             |
| `Changes`                       | A Field / Before / After table. Field labels are humanised from the path's leaf; the raw path isn't shown. Old values are muted and struck through; long values truncate with More.                                                                                                                                                                                       |
| `RawObject`                     | The Activity as JSON. Staff only; see below.                                                                                                                                                                                                                                                                                                                              |
| `Skeleton`                      | The first-load placeholders on their own (`rows`, `density`, `dayHeader`, `thread`, `delay`), for a list you render yourself.                                                                                                                                                                                                                                             |

`collapse` folds runs of repeated events (same actor, same resource, within 15 minutes) behind "+N similar". Left unset, comfortable feeds fold system changes only (`system`) and compact feeds fold everything (`all`); set it on Root or on a Feed to choose (`none` turns it off). A verb label is off by default (`<Activity.Feed verb />` turns it on); the sentence already says what happened. `timestamp` is `relative` by default (relative under Today, the time of day under earlier days); `clock`, `absolute` or `false` fix it. Every part takes a `className`, and each renders a `data-slot` attribute for targeting.

Narrow layouts follow the width a part gets, not the window's: the Toolbar and the Feed are each a size container (`@container/activity`), and their contents switch at 32rem. Root itself is not one, so `Activity.Summary` can sit in a shrink-to-fit header or popover. An `Activity.Item` or `Activity.Search` used outside them lays out narrow unless you wrap it in an element with the `@container/activity` class.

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
      return { href: `/projects/${projectId}/proxies/${encodeURIComponent(resource.name)}` }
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

### Your own activity

Tell Root who is looking, and their own changes read "You" instead of their name:

```tsx
<Activity.Root client={client} scope={scope} currentUser={{ uid: user.uid, email: user.email }}>
```

`currentUser` is `{ uid?, username?, email? }`; pass what the host knows. `username` is the name activities carry in `spec.actor.name` (usually the verified email), not a display name: "Alice Nguyen" never matches. An actor is the viewer when it is a person (never a service account or automation) and its `uid` is `currentUser.uid`, or its `name` or `email` is `currentUser.email` or `currentUser.username`, ignoring case. The `uid` is the iam User's name, which is also `resource.name` on the User link a summary carries, so a sentence in which someone else mentions the viewer is matched as well. Empty values never match.

Platform automation (controllers) is "Datum" everywhere by default: the name on rows and thread headers, "Datum · Automatic change" on the avatar and in the detail, no interface line for it, and no per-controller options in the actor filter or the row's filter menu (the "Show system activity" switch, which sets `changeSource`, shows or hides it as a whole). Two controllers in a row make one "Datum" thread, and their repeated changes fold together. Accessible names and hover text use "Datum" too. Internal names such as `networking.datumapis.com/network-services-operator` don't appear where the component names the actor; a policy that writes a controller's name into the summary's free text is shown as written (only a sentence that opens with the actor gets the label). Staff tools pass `showSystemDetails` to `Activity.Root` to name each controller as before. Service accounts are the customer's own and keep their names either way.

- A row's sentence and a thread's header open with "You" ("You updated HTTPProxy api-gateway", "You via CLI"). A mention anywhere else in a sentence is "you" ("Jordan Lee invited you to project acme-web"), and `Activity.Summary` reads "Updated by you · 3m ago".
- The name stays within reach. The avatar, its initials and its tooltip are unchanged; "You" carries the name and verified email as its `title` (hover text wherever the row is not itself a button, such as a thread header or the sheet's title); and the details keep the full name, followed by a quiet "(you)".
- Summaries are written in the third person and their words are never rewritten, so a name followed by "is", "was", "has" or "does", or by a possessive "'s", stays a name ("Alice Nguyen was invited to project acme-web").
- Filter options, chips and the "Only this" / "Exclude" menus keep real names. Without the prop nothing changes.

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

Ids are URL-encoded. An empty id, `.` or `..` would resolve to a different path once normalised, so `activityScopePath` throws for them (an error with `status: 400`, which the feed shows without retrying) instead of sending the request.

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
| `isStale`                                                | The rows in `activities` belong to an earlier query (other filters, search or range) while the current one loads: keep them, dimmed. A `refresh` of the same query does not set it.                                    |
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

- **Connecting.** A 2xx watch response counts as connected; the server sends nothing until an activity arrives. Proxies close idle streams (the portal's after about 12 seconds), and a clean close reconnects quietly without leaving `live`. Real errors back off exponentially, up to eight attempts, then `error`; coming back online, or back to the tab, tries again from there. 401/403 stops at `unavailable`. While the tab is hidden the stream is closed, and it reopens (with a gap-fill) when the tab is shown.
- **Gaps.** A watch starts at "now", with no replay. Each reconnect passes back the last resourceVersion. The first open, a reconnect after an error (or a rejected resourceVersion) and a return to the tab also fetch the first page of the same query, merging anything that landed between the query and the watch; a proxy's clean idle close just resumes, so an idle tab doesn't run a query every few seconds. A gap-fill response that arrives after the query changed is dropped, so one filter's items never leak into the next.
- **Filtering.** The server ignores CEL for watches (milo-os/activity#262), and only `spec.changeSource` works as a field selector, so every streamed item is re-checked with `matchActivity`, the client-side twin of `buildActivityCel`. Items only the server can judge (a raw `extra` filter or a search) trigger a first-page fetch instead of being inserted, at most one per 1.5s however fast they arrive.
- **Late items.** The stream is in publish order, not event time. Anything the processor re-publishes late (replays, retries, catch-up), or that reached storage after the list ran, arrives with its original, older timestamp. An arrival newer than the top row is shown at the top (or held behind "N new"). One older than the top row but inside the loaded window (newer than the oldest loaded row, or anywhere once there are no more pages) is inserted in its time position at once, without the pill, since it doesn't move what's above the reader. Anything older than the loaded window is dropped; paging brings it. Streamed items outside the time range never match, and the merged list is filtered by the range again.
- **Resuming.** A reconnect passes back the last resourceVersion. If the server rejects it (410 Gone, or another 4xx), the feed drops it and resumes from "now", relying on the gap-fill.
- **Refetches.** Streamed items are kept beside the fetched pages, not written into them, so a refetch that doesn't have them yet (they haven't reached storage) can't drop them.
- **Busy feeds.** Past 500 streamed items the feed re-anchors: it refetches the first page, keeps only the streamed items that page doesn't cover, and "Load more" carries on from that page. Nothing is evicted in between, so no rows go missing between the stream and the pages. Loaded older pages are replaced by the fresh first page.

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

**Summaries and actors.** `summarySegments(activity)` splits a summary into text and link segments using `spec.links`. A marker is matched as a whole name, not as any substring: a link to Workload `web` skips the `web` inside Instance `web-us-east-1-0` and takes the first place where it stands alone (letters, digits, `-` and `_` continue a name, and so does a `.` between two of them). Longer markers are placed first, ranges never overlap, and a marker that never stands alone falls back to its first occurrence. The activity's own resource name is a segment too when no link already points at that resource, linked to `spec.resource` so `resolveLink` can resolve it. Display names are substituted only on User link spans (never by free-text replacement) and keep the verified email as `marker` for a tooltip; `cleanDisplayName` strips control and bidi characters and caps self-asserted names. `splitLeadingActor` says whether a summary opens with its actor (what a thread row drops). `actorLabel`, `actorSecondary`, `actorInitials`, `actorKind` (person, service account, system) and `actorTypeLabel` cover the actor; a controller's label is the last segment of its name, and an actor of any other type is a person under the name the record carries.

**Verbs, interfaces, changes.** Activities have no verb field. `detectVerb(summary)` finds the first past-tense verb word for a badge (`VERB_LABELS`, `VERB_BADGE_TYPE`), and filtering by verb uses the same tokenizer client-side and an equivalent CEL expression server-side. `interfaceLabel(spec.interface)` gives "via CLI · datumctl"; the interface is client-reported, so show `INTERFACE_DISCLAIMER` nearby. `changeLabel('spec.rules[0].matches[0].path.value')` gives "Path".

**Grouping.** `groupByDay`, `groupByResource` and `groupByDayAndResource` make Today / Yesterday / `12 Nov` sections. `collapseRuns(activities, 'system')` folds repeated events by the same actor on the same resource within 15 minutes into one row with "+N similar"; the run's key stays stable when a live arrival becomes its head. `limitByRows` limits by visible rows rather than activities. `resourceMetaParts` and `resourceTitle` never produce blank segments.

**Time ranges.** `ACTIVITY_TIME_PRESETS` (last hour, 24 hours, 7 days, 30 days) map to relative API bounds, so a range stays "the last 24 hours" instead of freezing when it was picked. `ACTIVITY_PICKER_PRESETS` is the same list for `DateTimeRangePicker`, with `activityTimeRangeToPicker` / `activityTimeRangeFromPicker` to convert. `activityTimeRangeLabel`, `isOpenEndedTimeRange`, `resolveActivityTimeBound` and `inTimeRange` (with a minute of clock-skew slack) do the rest. The feed re-checks a relative start on a 30-second clock, so rows drop off as they age out of "the last hour".

**URL state.** `parseActivityUrlState`, `writeActivityUrlState` and `ACTIVITY_URL_KEYS`, as described under [URL state](#url-state-1).

## Fixtures

`@datum-cloud/datum-ui/activity/fixtures` has a week of realistic activities (`activityFixtures`, or `createActivityFixtures(now)`) and `createActivityFixtureClient()`, an in-memory `ActivityClient` that honours filters, search, ranges and paging, serves facets, and streams a new activity every few seconds. `emit(activity)` pushes one on demand, and `scenario: 'empty' | 'forbidden' | 'error' | 'slow' | 'pending'` covers the other states (`pending` never answers, to hold a loading state on screen). `createActivityThreadFixtures()` is a second set that falls into threads. `evaluateActivityCel` is the small CEL evaluator behind it, handy for checking client/server filter parity in tests.

```ts
import { createActivityFixtureClient } from '@datum-cloud/datum-ui/activity/fixtures'

const client = createActivityFixtureClient({ liveEveryMs: 5_000 })
```
