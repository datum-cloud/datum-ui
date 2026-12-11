---
"@datum-cloud/datum-ui": minor
---

Kubernetes events and audit logs in the log explorer, from `@datum-cloud/datum-ui/logs`.

`Events.Explorer` and `AuditLogs.Explorer` drop in with a `client` and a `scope` (project, organization, user or platform, as for Activity): `createEventsHttpClient` and `createAuditLogsHttpClient` take the same `baseUrl`, `fetch`, `headers` and `scopePath` options as `createActivityHttpClient`. They default to the last 24 hours, page through results with Load more (or as you scroll), and fill the filter sidebar from the APIs' facet queries. To build your own page, `useEventsLogs` and `useAuditLogs` return the props for `Logs.Root`, and `useEventsUrlState` / `useAuditLogsUrlState` keep the view in the address bar.

Events show their type (Warning or Normal, as a labelled badge), reason, involved object (linked through `resolveLink`), message, count and source, and the detail lists the involved and related objects and every event field. Filter by type, reason, kind, namespace and source, and search messages. Turn on Live to stream new events as they happen.

Audit logs show the response code, verb, resource, namespace, user (service accounts are marked as such) and client. The detail lists the request, the user and where they connected from, the response, the object and its annotations, with the request and response bodies collapsed until opened; those bodies are for staff and provider tools. Filter by verb, status class, resource, API group, namespace and user, search by name, namespace, user or audit ID, and (with `celFilter`) add your own CEL filter. Every value is escaped before it reaches the server. Audit logs can't be streamed, so there is no Live toggle.

`Logs.Root` gains what these sources needed, for any host: `onLoadMore` / `hasMore` / `isFetchingMore` / `loadMoreError` for paging, `renderDetail`, `renderDetailTitle` and `renderDetailBadge` with `Logs.DetailSection` for custom detail sections, `Logs.Link` and `linkComponent` for links in cells, `liveAvailable` and `liveStatus` for the Live toggle, and `labels` for its wording. `LogEntry` can carry its source record as `data`. `<Logs.Explorer timeline={false} toolbar={…} />` leaves out the histogram and adds toolbar controls. Loki explorers are unchanged, except that a URL now keeps at most 50 values per filter.

`@datum-cloud/datum-ui/logs/fixtures` adds in-memory events and audit-log clients for stories and tests.

The log explorer now looks like Datum's list tables (`DataTable`'s compact density), for every host. The table has a 36px small-caps header on the table-header surface, `px-4 py-2` rows with column dividers, a light hover and a muted fill for the open row. Text columns are sans-serif, with monospace kept for timestamps, status codes and paths. Event types and audit response codes are `Badge`s. The toolbar is a 40px bar with a borderless search and smaller controls. The filter sidebar is 240px, as in the portals' list rail, with an active count, Clear for all filters and for each group, and collapsible groups. On desktop, a button on its edge hides the sidebar, and a Show filters button at the start of the toolbar brings it back. `Logs.Explorer` takes `defaultFiltersCollapsed`, or `filtersCollapsed` with `onFiltersCollapsedChange`, to set or control this. `Logs.Toolbar` takes a `leading` slot.

`<Logs.Explorer layout="fill" />` is for a host that gives the explorer a bounded area. It fills its parent's height and width with no viewport cap, and the sidebar and the table each scroll inside it. The default (`layout="auto"`) keeps the viewport cap. On `Events.Explorer` and `AuditLogs.Explorer`, pass these through `explorer={{ layout: 'fill' }}`.
