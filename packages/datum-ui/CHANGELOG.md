# @datum-cloud/datum-ui

## 3.18.1

### Patch Changes

- fa6a8b5: The assistant's error message now shows Error Patch beside the text, and the empty chat history shows Sleeping Patch above "No saved chats" (and "No archived chats"). A search with no matches stays text-only.
- 958e6ef: The "Thought for Ns" row in the assistant now shows Curious Patch instead of the brain icon, on web and native. On web the mark still pulses while the reasoning streams.

## 3.18.0

### Minor Changes

- a969d2c: `@datum-cloud/datum-ui/sortable-list` is a new entry: `SortableList`, a vertical list the user reorders by dragging each item's handle, with the pointer, touch or keyboard (focus the handle, Space to pick up, arrows to move, Space to drop, Escape to cancel). Screen readers hear each step, named with `getLabel`.
  
  The list stays controlled: `onMove(from, to)` reports the move and the caller reorders its own items, for example with the exported `moveItem`. Each list is its own drag area, so lists can nest without items moving between them. It needs the optional peers `@dnd-kit/core` and `@dnd-kit/sortable`.
  
  `Button`'s `ref` now accepts a callback ref as well as a ref object.

## 3.17.0

### Minor Changes

- c132330: Patch, the assistant's character, on web and React Native.
  
  `@datum-cloud/datum-ui/patch` is a new entry with 19 pose components (`PatchHelpful`, `PatchCurious` and the rest) and three animated loaders: `PatchLoaderCurious`, `PatchLoaderBlissful` and `PatchLoaderSleeping`. The loaders respect reduced motion. The art and motion data are generated from the design SVGs and live in `@datum-cloud/datum-ui-assistant-core`, together with the pure motion helpers both platforms share. `@datum-cloud/datum-ui-native` ships the same poses and loaders on React Native.
  
  What changes in the assistant UI: the empty state now shows `PatchHelpful` in place of the brain glyph, on web and native. The compact avatar is Curious Patch (`PatchCurious`), bigger and centred on the reply's first line. It plays the Curious loader for the whole streaming turn and settles back to the still pose when the reply ends. In the wide layout, a "thinking" wait shows the Curious loader instead of three dots. In compact mode the tool row shows its label as shimmering text instead of dots; the wide layout keeps the dots, and `LoadingDots` is unchanged.
  
  `PatchArt` in `@datum-cloud/datum-ui-assistant-core` gains a required `bounds` field, the box around each figure's visible art.
  
  `BrainGlyph` is deprecated in both packages. Use `PatchHelpful` from `@datum-cloud/datum-ui/patch` (or the native package's `PatchHelpful`). It still renders.

### Patch Changes

- Updated dependencies [c132330]
  - @datum-cloud/datum-ui-assistant-core@0.3.0

## 3.16.0

### Minor Changes

- e003575: Kubernetes events and audit logs in the log explorer, from `@datum-cloud/datum-ui/logs`.
  
  `Events.Explorer` and `AuditLogs.Explorer` drop in with a `client` and a `scope` (project, organization, user or platform, as for Activity): `createEventsHttpClient` and `createAuditLogsHttpClient` take the same `baseUrl`, `fetch`, `headers` and `scopePath` options as `createActivityHttpClient`. They default to the last 24 hours, page through results with Load more (or as you scroll), and fill the filter sidebar from the APIs' facet queries. To build your own page, `useEventsLogs` and `useAuditLogs` return the props for `Logs.Root`, and `useEventsUrlState` / `useAuditLogsUrlState` keep the view in the address bar.
  
  Events show their type (Warning or Normal, as a labelled badge), reason, involved object (linked through `resolveLink`), message, count and source, and the detail lists the involved and related objects and every event field. Filter by type, reason, kind, namespace and source, and search messages. Turn on Live to stream new events as they happen.
  
  Audit logs show the response code, verb, resource, namespace, user (service accounts are marked as such) and client. The detail lists the request, the user and where they connected from, the response, the object and its annotations, with the request and response bodies collapsed until opened; those bodies are for staff and provider tools. Filter by verb, status class, resource, API group, namespace and user, search by name, namespace, user or audit ID, and (with `celFilter`) add your own CEL filter. Every value is escaped before it reaches the server. Audit logs can't be streamed, so there is no Live toggle.
  
  `Logs.Root` gains what these sources needed, for any host: `onLoadMore` / `hasMore` / `isFetchingMore` / `loadMoreError` for paging, `renderDetail`, `renderDetailTitle` and `renderDetailBadge` with `Logs.DetailSection` for custom detail sections, `Logs.Link` and `linkComponent` for links in cells, `liveAvailable` and `liveStatus` for the Live toggle, and `labels` for its wording. `LogEntry` can carry its source record as `data`. `<Logs.Explorer timeline={false} toolbar={…} />` leaves out the histogram and adds toolbar controls. Loki explorers are unchanged, except that a URL now keeps at most 50 values per filter.
  
  `@datum-cloud/datum-ui/logs/fixtures` adds in-memory events and audit-log clients for stories and tests.
  
  The log explorer now looks like Datum's list tables (`DataTable`'s compact density), for every host. The table has a 36px small-caps header on the table-header surface, `px-4 py-2` rows with column dividers, a light hover and a muted fill for the open row. Text columns are sans-serif, with monospace kept for timestamps, status codes and paths. Event types and audit response codes are `Badge`s. The toolbar is a 40px bar with a borderless search and smaller controls. The filter sidebar is 240px, as in the portals' list rail, with an active count, Clear for all filters and for each group, and collapsible groups. On desktop, a button on its edge hides the sidebar, and a Show filters button at the start of the toolbar brings it back. `Logs.Explorer` takes `defaultFiltersCollapsed`, or `filtersCollapsed` with `onFiltersCollapsedChange`, to set or control this. `Logs.Toolbar` takes a `leading` slot.
  
  `<Logs.Explorer layout="fill" />` is for a host that gives the explorer a bounded area. It fills its parent's height and width with no viewport cap, and the sidebar and the table each scroll inside it. The default (`layout="auto"`) keeps the viewport cap. On `Events.Explorer` and `AuditLogs.Explorer`, pass these through `explorer={{ layout: 'fill' }}`.

### Patch Changes

- e003575: The log explorer stays fast with thousands of rows. The table now renders only the rows near the view, so events, audit logs and Loki logs scroll, select and page smoothly however many are loaded. It needs `@tanstack/react-virtual`, which is already an optional peer dependency of the package: install it if your app uses `@datum-cloud/datum-ui/logs` and doesn't have it yet.
  
  Nothing changes in the API. The header, column widths, selection, detail panel, Load more and the loading, empty and error states look and behave as before. The arrow keys and the detail panel's arrows now scroll the selected row into view, new Live rows no longer push the rows you are reading down the page unless you are at the top, and scrolling to the end loads one page at a time.
  
  `Logs.Explorer` is now at most as tall as the viewport below its top, so on a page that scrolls its table scrolls inside it instead of growing the page. Give it a height or a `max-h-*` class to size it yourself (on `Events.Explorer` and `AuditLogs.Explorer`, through `explorer={{ className }}`).

## 3.15.0

### Minor Changes

- fde68fb: New `@datum-cloud/datum-ui/activity` entry for Activity API feeds. It needs the `motion` peer dependency and the optional `date-fns` and `date-fns-tz` peers (for its dates): install them alongside it.
  
  Components: `Activity.Root` takes a `client` and a `scope`, runs the feed and holds the view state (filters, time range, grouping, open detail, live; each controllable, so `useActivityUrlState()` spreads straight onto it). Compose a full page with `<Activity.Explorer />`, a panel with `<Activity.Feed density="compact" limit={5} viewAll={{ href }} />`, or a resource header line with `<Activity.Summary />` ("Updated by Alice Nguyen · 3m ago"). The parts include `Toolbar`, `Search`, `Filters` (the Filter button: `Where [field] [is any of / is none of] [values]` rows over the same `ActivityFilters`, built on `@datum-cloud/datum-ui/filter-builder`), `ActiveFilters`, `TimeRange`, `DisplayOptions`, `GroupToggle`, `LiveToggle`, `LiveStatus`, `Feed`, `Item`, `Actor`, `ViewAll`, `Detail`, `DetailContent`, `InlineDetail`, `Changes` and `RawObject`.
  
  Pass `currentUser` (`{ uid?, username?, email? }`; `username` is the actor name activities carry, usually the verified email, not a display name) to `Activity.Root` and the viewer's own changes read "You" in rows and thread headers ("you" mid-sentence, "(you)" after their name in the details); without it nothing changes.
  
  Platform automation shows as "Datum" ("Automatic change" on hover and in the details), in rows, thread headers, filter options, chips, accessible names and hover text, rather than by its internal controller name; consecutive changes by different controllers share one thread and fold together. A controller name a policy writes into a summary's free text is shown as written. The "Show system activity" switch (`changeSource`) shows or hides automation as a whole. Staff tools pass `showSystemDetails` to `Activity.Root` to see each controller.
  
  The design is quiet, and the page layout takes after Vercel's team activity page. The Explorer is one centred column. Each row is one sentence that wraps rather than truncates, with the actor and resource in medium weight, a 28px round mark (avatars for people, the Datum mark for automation, the interface as a badge on its corner) and the time at the right: relative under Today, the time of day under earlier day headers. Consecutive changes by the same actor through the same interface become a thread: the actor once in a header ("Ben Ortiz via CLI"), the events beneath on a rail, four at first and then "Show N more". Rows open their details in place (`detail="inline"`, the Explorer's default): the exact time, actor, interface, resource and event id, then field changes as a Before / After table; the raw JSON view is opt-in (`rawObject`) for staff tools. `Activity.Detail` is the same in a right-hand sheet. System activity is hidden by default (`DEFAULT_ACTIVITY_FILTERS`), behind a removable "Hide system activity" chip and a "Show system activity" switch in the display options; pass `defaultFilters={{}}` to show it. Toolbar controls are 36px, like other datum-ui toolbars; on a narrow feed the search takes its own line and each row's time moves under its sentence. The feed folds repeated events into "+N similar" and can group by resource. Live arrivals wait behind an "N new" pill while you're scrolled down, and are announced to screen readers. Resource mentions become links through `resolveLink`. Resource names in a sentence are matched as whole names, and, with `showSystemDetails`, controllers are named by the last part of their name. Loading states keep the layout still: placeholders shaped like the rows (after 180ms, so quick answers show none), earlier rows kept and dimmed while a new query loads. Compact feeds (`density="compact"`) keep one truncating line per row for panels.
  
  Data layer: an `ActivityClient` transport interface, `createActivityHttpClient({ baseUrl })` for the aggregated API (scope-aware paths, NDJSON watch), and a headless `useActivityFeed` hook. The hook handles paging, live updates with gap-fill, holding new arrivals behind an "N new" count, and dropping late or out-of-range items. A busy live feed re-anchors on a fresh first page rather than evicting streamed rows, so "Load more" always continues where the list ends; the stream closes while the tab is hidden and catches up on return. Also included: `useActivityUrlState`, `useActivityFacets`, `useActivityByName`, and pure helpers for CEL filters, client-side matching, summaries, actors, verbs, grouping and time ranges. `@datum-cloud/datum-ui/activity/fixtures` adds sample activities (including a set that falls into threads) and an in-memory client. No new dependencies.
- 20196c1: New `@datum-cloud/datum-ui/filter-builder` entry: a rule-based Filter button.
  
  `FilterBuilder` is a `Filter` button with a count of the rules that apply and a joined × that clears them. It opens an editor of rows reading `Where [field] [operator] [value]`, joined by one "and" / "or" for the whole set, with "Add filter" and "Clear all filters". Fields are `text` (contains, does not contain, is, is empty), `enum` (is any of, is none of, picked from a searchable multi-select with counts and optional async search), `number` (equals, greater than, less than) and `date` (in the last N days, before, after). Unlike one-value-per-column filters, rules can repeat a field. Rows still being written filter nothing, are never reported through `onChange` (so the value can live in a URL) and are dropped when the editor closes. An open editor always has a row: it opens on a blank one when there are no rules, and removing the last row or clearing closes it.
  
  `size` sets the trigger's height: `xs` (28px, the default) or `small` (36px, with a matching clear button), to sit beside other 36px toolbar controls.
  
  It is controlled (`value` / `onChange`) or uncontrolled (`defaultValue`), and only edits a `FilterRuleSet`: apply it to rows you hold with `applyRules(data, ruleSet, fields)`, or translate it into a server query. Enum values show a count from the option's own `count` (server facets), else counted from `data` when given, else none. `conjunctions={['and']}` fixes the conjunction and hides its picker; a field's `operators` limits what it offers. Every string comes from `labels`, with English defaults, and the rows and their controls are labelled for assistive technology.
  
  Helpers: `applyRules`, `isRuleComplete`, `blankRule`, `nextRuleId`, `fieldOperators`, `emptyValue`, `OPERATORS`, `VALUE_KIND`, `EMPTY_RULE_SET`, and `serializeRuleSet` / `parseRuleSet`, which turn a rule set into a compact string for a query parameter (`and;email:contains:datum;access:anyOf:Pending,Approved`) and back. No new dependencies.

### Patch Changes

- 0ea2bca: Inputs, selects and textareas on narrow screens now render at their designed size outside iOS. The 16px rule that stops iOS Safari zooming into a focused field now applies only on iOS (`@supports (-webkit-touch-callout: none)`), at every width, so landscape iPhones and iPads are covered too; Android and narrow desktop windows no longer get 16px text in every field.
  
  `useControllableState` (behind `GroupedTable`, `Logs`, `FilterBuilder` and other controllable components) drops a pending requested value whenever the parent renders a different value. Before, a parent that went A → B → A, or ignored a request and rendered something else, could make the next updater function build on the stale request instead of the value on screen.

## 3.14.0

### Minor Changes

- 1cc3d9c: Assistant messages now show a "Stopped" or "Didn’t finish" marker when their `metadata.status` is `interrupted` or `failed`, even on a turn with no text. A message with no status renders as before. `turnStatusOf` and the `AssistantTurnStatus` and `AssistantMessageMetadata` types are exported.

## 3.13.2

### Patch Changes

- 8483c5d: `RichTextEditor` no longer throws when its schema is set to null while the editor is mounted. Effects now skip editor instances whose schema was nulled mid-lifecycle instead of running against them.

## 3.13.1

### Patch Changes

- e97ca37: Buttons with an icon now use less padding on the icon's side, so the icon no longer looks pushed in from the edge. The icon side goes from 10px to 8px on `xs`, 12px to 10px on `small`, 16px to 12px on `default` and 32px to 24px on `large`; the text side is unchanged. This applies to `Button` and `LinkButton`, and to the start side while a button shows its loading spinner. A `className` that sets horizontal padding still wins.
  
  Icon-only `small` buttons are now square (36px by 36px). They were 32px wide and 36px tall.

## 3.13.0

### Minor Changes

- 4cafc46: Assistant replies load images only from origins listed in the new `imageOrigins` config option; other images show as a link or as text. On native, SVG images always show as a link, since an SVG can load images from other origins. Links written `//host` or `/\host` now open as external links, and `UserMessage` sanitizes its `html` itself. Hosts that want images in replies must list their origins.
- 215551b: Adds `@datum-cloud/datum-ui/error-content`: `ErrorContent`, `describeApiError` and `ErrorDescriptionProvider` for plain-language errors that keep the raw text under Error details. A failed `DataTable.Server` load now shows an error with Retry instead of "No results."; the store has `refetch()` and `DataTable.Content` takes `errorContent`. TaskQueue formats thrown errors (override with `formatError`) and shows the raw text in its summary. Dropzone explains each rejected file and adds `onReject`.

### Patch Changes

- 7b148db: Select dropdowns now fit the space on screen. They were always up to 24rem tall, so when there wasn't that much room above or below the field (a phone, or a field low on the page) the list ran off screen and its first or last options couldn't be reached. They now shrink to the space available and scroll.
- Updated dependencies [4cafc46]
  - @datum-cloud/datum-ui-assistant-core@0.2.0

## 3.12.1

### Patch Changes

- 991050f: Fix `CodeEditor` crashing when a page renders on the server: import `Editor` from `@monaco-editor/react` by name, since Node loads the package's CommonJS build, where the default import is the whole module object.

## 3.12.0

### Minor Changes

- 202d9f4: Add an optional `confirm` field to `ActionItem` so MoreActions and data-table or grouped-table row actions ask in a dialog before running `onClick`, and an optional `onCloseAutoFocus` prop on `Dialog.Content` for returning focus from a controlled dialog.

### Patch Changes

- f661f8f: Make `Autosearch` call the latest `onSearch` and `onValueChange` props when a pending debounce fires or a single result auto-selects, instead of the handlers from an earlier render.
- 778598e: `Text copyable` and the assistant message copy action now show a check for two seconds after a successful copy, no longer throw when the browser has no clipboard (insecure origins), and `Text copyable` also copies the text of nested element children.
- f661f8f: Sync a changed `pageSize` (or server `limit`) prop into the DataTable store from `useDataTableClient`, `useDataTableServer` and the server provider, not only from the client provider.
- 778598e: Mark the `DataTableContextValue` type as deprecated, because nothing provides that value any more; read table state through the `useDataTable*` selector hooks instead.
- 0f952d5: Stop the form adapters marking optional fields that use `.transform()`, `.catch()` or `z.preprocess()` as required, so they no longer show a required asterisk or `aria-required`. Schema defaults now read through the same wrappers, so fields wrapped in `.catch()`, `.readonly()`, `.nonoptional()`, `.prefault()` or `z.preprocess()` start from their type's empty value (or the prefault value) instead of `undefined`.
- 202d9f4: `Form.CopyBox` now uses theme tokens for its surface and value text, so it is readable in dark mode and the value meets 4.5:1 contrast in both themes.
- f661f8f: Make `CodeEditor` and `MapTileLayer` follow the `ThemeProvider` resolved theme, so a `system` theme on a dark OS gets the dark editor and an explicit light or dark choice gets the matching map tiles. `MapTileLayer` also accepts an optional `theme` prop to force light or dark tiles.
- 2be5b0e: Stop `RichTextEditor` throwing when `disabled`, `content` or `placeholder` change after its Tiptap editor was destroyed, which crashed under React StrictMode effect re-runs.
- 202d9f4: Warning and info toasts now have their own muted colours (new `toast-warning-*` and `toast-info-*` tokens) instead of reusing the error and success ones, and every status toast shows a labelled status icon. `toast.message` keeps its current look. The toast root now lays out as a flex row and carries a `data-variant` attribute.

## 3.11.0

### Minor Changes

- 184265b: `Logs.Root` takes `isFetching` for requests made while earlier results are still showing (filter, search or range changes, refreshes). The explorer keeps those results, dims the rows, spins the Refresh icon and shows a progress bar under the toolbar instead of swapping to skeletons, which are now only for the first load (`isLoading`). No bar shows while Live is on. While a request is in flight, `Logs.Root` also keeps the last facets that had options, so filters don't blank out on each click.

### Patch Changes

- 47524ff: `Logs.Filters` opens every filter group by default instead of only the first, so all options show at once and the list no longer collapses when it replaces the loading skeleton.
- b796868: Picker triggers no longer nest a `<button>` for the clear X. The browser closed the trigger early on server-rendered pages, so the X showed below the field until hydration. The X is now a focusable `role="button"` element that Enter and Space activate.

## 3.10.0

### Minor Changes

- 696413a: `Logs.Filters` keeps ticked values listed even when the facet data stops including them, so a selection can always be cleared. Previously, if a host built facets from rows already narrowed by the selection, the other options and sometimes the ticked one disappeared. New `buildLogFacetCountQuery` and `facetFromLokiCounts` helpers let hosts fetch each facet's full option list and counts for the time range from Loki, independent of what is ticked.
- 696413a: New `useLogsUrlState()` hook in `@datum-cloud/datum-ui/logs` keeps the log explorer's time range, filters, search, live toggle and open row in the query string, so a refresh or a shared link reopens the same view. Spread its result onto `Logs.Root`. It uses the History API by default, or takes React Router's `useSearchParams()` pair. `parseLogsUrlState` and `writeLogsUrlState` do the same conversion without React.

### Patch Changes

- 7874f9e: Select, Autocomplete, MultiSelect, the date/time pickers and `ButtonGroupText` now share one trigger style, so they line up when they sit side by side in a toolbar. Each one uses 12px inline padding, `text-sm` at regular weight, the `Input` placeholder colour, and 16px muted icons with an 8px gap, so every chevron or clear icon ends 12px from the right border. Before this change, `SelectTrigger` was medium weight with a faded chevron. The picker trigger used `px-4` with Button colours and a hover fill. MultiSelect's chevron sat about 24px in, and `ButtonGroupText` was medium weight with `px-4`. A new Storybook page, Foundations / Field Alignment, shows the triggers together. Trigger icons (chevrons, calendar, clear) now use the `Icon` wrapper's 1px stroke instead of lucide's heavier default, the clear X is 14px so it doesn't outweigh the chevron next to it, and MultiSelect keeps `px-3` on the left when it shows chips. The logs toolbar search box is now `h-9`, matching the Live, Refresh and Export buttons beside it.

## 3.9.0

### Minor Changes

- 1cd6406: Make `useBreakpoint` hydrate safely by starting from an optional `initial` breakpoint (defaulting to `desktop`) and measuring the viewport after mount.

## 3.8.0

### Minor Changes

- 4103463: Animate `Checkbox`, `RadioGroup`, `Switch`, `Collapsible`, copy buttons and chips with Motion, and redraw the spinner.
  
  - `Checkbox`: the check mark draws on when ticked and fades out quickly when cleared, and the box presses in slightly on click. The indeterminate state now shows a dash on a filled box instead of a tick on an empty one.
  - `RadioGroupItem`: the dot pops in from half size with a small spring and fades out when another option is chosen.
  - `Switch`: the thumb slides on a light spring, stretches toward its destination while the pointer is held, and the on/off glyphs cross-fade.
  - `Spinner` and `SpinnerIcon`: a faint track with an arc that fades from a transparent tail to a solid head, turning once every 0.8s. The rotation runs through the Web Animations API, so it stays smooth while the main thread is busy. The track now follows the arc colour by default (`trackClassName` still overrides it), and `Spinner` takes its colour from `className`, defaulting to `text-primary`.
  - `CollapsibleContent`: height and opacity animate open and closed, and reverse smoothly when toggled mid-way. The content stays mounted (inert while closed, hidden once the close finishes) instead of being unmounted. `className` now goes on an inner wrapper, so padding no longer holds a closed panel open. `AppNavigation` keeps its own collapse animation.
  - Copy buttons in `Form.CopyBox`, the logs detail panel and assistant messages: the copy icon cross-fades into a check while the copied state lasts. Each logs copy button now tracks its own state, so only the one clicked changes.
  - `TagsInput` and `MultiSelect` chips: chips fade and scale in when added; when one is removed it fades out and the chips after it slide into the gap.
  
  Under reduced motion the controls keep their fades but drop the movement; the spinner keeps turning.
  
  `motion` is now a required peer dependency. It was optional, but `Tabs` and the root entry already imported it.

## 3.7.1

### Patch Changes

- `AssistantPlanCard` keeps its own clock, so a waiting plan turns expired at its `expiresAt` even while nothing else redraws the conversation; before, an idle card kept Approve enabled after its plan ran out. A `data-plan` part with no `id` now shows as itself with Approve disabled, instead of reading as replaced once another plan exists.
- 095fa99: Update runtime dependencies.

## 3.7.0

### Minor Changes

- dfbd0d0: Rework the assistant's `density="compact"` to match the inline Patch mock on the project home page. The conversation now fills the host's width with 1.75rem side padding instead of a centered 42rem column, body text is back at `text-sm` with relaxed line height, the avatar is a filled brand circle, user bubbles use `bg-muted` with even corners, inline code is plain mono text that wraps anywhere, and the copy and download actions are left out (a host's own `messageActions` still render). `PromptCard` takes a new `density` prop: `compact` is a one-row field with an outline send button. The default density renders exactly as before.
  
  Add `AssistantChoiceChips`, a pick-one question drawn as a row of buttons. `AssistantMessage` renders a `data-choices` part (`CHOICES_PART_TYPE`, with `AssistantChoicesData`) with it, and `Conversation` and `AssistantWorkspace` take an `onChoose(messageId, option)` callback. Only the latest turn's question can be answered, and only once it has finished streaming. A picked option stays marked with a check and the others fade.

  Add `AssistantPlanCard`, a plan the assistant settled drawn as a card: one row per resource with its summary, a Create or Update badge and any diff, the YAML on request, and Approve and Change buttons. `AssistantMessage` renders a `data-plan` part (`PLAN_PART_TYPE`, with `AssistantPlanData`) with it, and `Conversation` and `AssistantWorkspace` take `onApprovePlan(messageId, planId)` and `onChangePlan(messageId, planId)`. The host tracks pending, applying, applied and failed; the card works out expired from `expiresAt` and replaced from whether a newer plan exists, and only the newest plan can be approved.

## 3.6.0

### Minor Changes

- c0a3857: Add an opt-in `density="compact"` to the assistant's `Conversation` (also accepted by `AssistantMessage` and `UserMessage`) for a conversation embedded in another page: the assistant avatar sits beside each assistant turn, user turns stay right-aligned bubbles, the column narrows to 42rem (composer included), body text drops one step, and markdown spacing tightens with headings at body size. Exports a `ConversationDensity` type. The default density renders exactly as before.

## 3.5.1

### Patch Changes

- ff0fe8c: Add `@datum-cloud/datum-ui-assistant-core`, the platform-free core of the assistant ("Patch"): the shared types, `DEFAULT_ASSISTANT_CONFIG` data, the message and tool derivations, an event → `UIMessage` reducer, transcript mapping, an SSE parser over any `ReadableStream`, an A2A stream adapter, and a chat transport (`sendStreaming` / `cancel` / `getTask` / `rename` plus the history helpers) with `fetch`, base URL and token injected. `@datum-cloud/datum-ui-native` gains the assistant components built on it (thread, messages with markdown, composer, suggestions, empty state, thinking block, loading dots, conversation rows). The web assistant in `@datum-cloud/datum-ui` now takes its helpers and types from the core, with no change in behaviour.
- Updated dependencies [ff0fe8c]
  - @datum-cloud/datum-ui-assistant-core@0.1.0

## 3.5.0

### Minor Changes

- f515b27: Export the bundled font files at `@datum-cloud/datum-ui/fonts/*`, so apps can preload the same file the stylesheets load.
- 22be738: Add a `@datum-cloud/datum-ui/rich-text-content` entry that exports `RichTextContent` without the editor, so apps that only display rich text don't download tiptap and prosemirror.

## 3.4.1

### Patch Changes

- e4e4db8: Remove the border from light badges, and use a readable gray for the muted light badge in light mode.

## 3.4.0

### Minor Changes

- 1593e7c: Add `orientation` and `onClose` to `AssistantWorkspace`. `orientation="vertical"` suits a tall, narrow container such as a side dock: the left rail folds into a top bar (history toggle, title, new chat), history opens as a drawer over the content instead of narrowing it, and the empty state tightens up. `horizontal` stays the default. `onClose` renders a close button inside the workspace's own header, so a host panel no longer has to overlay one on top of the header's controls.
  
  Every assistant icon now renders through `Icon`, so they share the library's 1px stroke instead of lucide's heavier default.

### Patch Changes

- 008d607: Keep `AppNavigation` rows at the same height whether the sidebar is collapsed or expanded, so hover-expanding no longer shifts the hovered item out from under the pointer. Group headers keep their row in the icon rail (shown as a short rule), and rail rows lose the extra baseline space under their tooltip wrapper. Group headers also no longer take an active background when a child route is selected.
  
  Collapsing and expanding is now one smooth motion: icons stay at the same position in both states, rows shrink with the sidebar instead of snapping to the rail shape first, and labels, badges and chevrons fade out as the edge passes them. Rail tooltips open only for a hover that starts while the sidebar is collapsed, so leaving a hover-expanded sidebar no longer flashes the last row's tooltip.

## 3.3.0

### Minor Changes

- fd3a51d: Raise the `js-yaml` peer floor to `>=5.4.1`.
  
  js-yaml 5.4.0 and earlier are affected by GHSA-r3ph-w7gj-g6xm: `maxTotalMergeKeys` does not count empty mappings, so a document can merge a long sequence of them repeatedly and burn CPU without ever reaching the configured limit. The fix landed in 5.4.1, so the peer range starts there. The old floor was `>=5.2.2`, which let a consumer install an affected version.
- 774c4bf: Raise the `@tiptap/*` peer floors to `>=3.30.5`.
  
  `@tiptap/core` 3.7.0 through 3.30.4 carries a HIGH quadratic ReDoS in block and inline Markdown attribute parsing, and every version below 3.30.4 also lets `mergeAttributes()` turn an own `__proto__` key into an inherited executable DOM attribute. The old floor of `>=3.27.1` let a consumer install an affected version.
  
  Each `@tiptap` package pins `@tiptap/core` to its own exact version, so raising the floor on the six packages this library declares is enough to guarantee a patched core. If you are pinned below 3.30.5, move the `@tiptap` family together, since each package declares an exact-version peer on the others.

## 3.2.0

### Minor Changes

- ef955a1: Tidier `AppNavigation` sections and spacing.
  
  - `group` headers line up with the item icons below them, get space above, and hide in the icon rail, which now shows each item's icon instead of one button per section.
  - Items under a `group` render as top-level rows, so they match the height of other top-level rows.
  - Rows sit further from the sidebar edge, and nested rows line up under their parent's label.

## 3.1.0

### Minor Changes

- f33a169: Headings below 16px now have somewhere to sit. The type scale's display steps start at 16px (`Title` level 6), so a section or card heading at 14px had no level and had to fall back to a raw size class.
  
  - `Title` gains `level={7}`, the 14px floor of the scale. It renders an `h6`, since there is no `h7`, and `as` still overrides the element where the document outline and the visual size disagree.
  - `Text` accepts `as="h1"` … `"h6"`, for a heading that has to stay in the outline at a size below the scale's heading floor.

## 3.0.0

### Major Changes

- 57eddf2: One type scale, `5xs` through `8xl`, now backs both the raw `text-*` utilities and the Typography components, so `text-sm` and `<Text size="sm">` always render the same size. The scale is defined in the alpha theme; Storybook "Docs/Type Scale" has the rules and the full table.
  
  - New steps below `xs`: `text-5xs` (9px), `text-4xs` (10px), `text-3xs` (11px), `text-2xs` (12px). `text-1xs` is removed, and `text-2xs` changes meaning from 9px to 12px — the old 9px size is now `text-5xs`.
  - `xs` through `lg` keep their sizes on every screen. `xl` and larger shrink on tablet (< 1024px) and mobile (< 768px), always to another step in the scale. The desktop values are unchanged.
  - `Text` and `Paragraph` accept every step. `size="base"` is now a real 16px (it used to render 14px, the same as `sm`), and the default size is `sm`, so text with no `size` still renders 14px.
  - `Title` levels map to one step each (`1` → `4xl` … `6` → `base`) instead of per-level `md:` / `lg:` classes. Desktop sizes are unchanged; tablet and mobile sizes follow the scale.
  - Components that used hard-coded `text-[10px]` / `text-[11px]` now use `text-4xs` / `text-3xs` (same size). The calendar weekday labels move from 12.8px to 13px; every other component keeps its rendered size.
  
  - `Text` and `Title` inherit their parent's color when `textColor` is unset, instead of forcing `text-foreground`. Top-level text is unchanged because `body` sets the foreground color; text inside a colored parent (alert, badge, muted container) now follows it. `textColor="default"` still forces foreground.
  - New theme tokens `--success`, `--warning` and `--info` give `text-success`, `text-warning` and `text-info` utilities. `textColor` `success` / `warning` / `info` use them instead of raw green / yellow / blue palette classes. Values match the old palette colors, so nothing changes visually.
  
  - `Text` no longer applies `leading-relaxed`. Each step carries its own line height, so `<Text size="sm">` and `text-sm` now render identically; pass a `leading-*` class for a different rhythm. `Paragraph` keeps its `spacing` prop, whose `normal` default is still `leading-relaxed`.
  
  Migrating: rename `text-2xs` → `text-5xs` first, then `text-1xs` → `text-2xs`, then change `size="base"` to `size="sm"` on `Text` / `Paragraph` (or drop the prop). Check `Text` / `Title` without a `textColor` that sit inside a colored parent; add `textColor="default"` only where the old forced foreground was intended.

## 2.12.0

### Minor Changes

- 25e0bc6: `DataTable.Content`'s `density="compact"` cell padding moves from `py-0.5` to `py-2` (~36-40px rows), matching a same-day follow-up fix to staff-portal's own list-table row height. `DataTable.ListPanel` now forwards `tableClassName`, `headerClassName`, `headerRowClassName`, `headerCellClassName`, `bodyClassName`, `rowClassName`, and `cellClassName` to its internal `DataTable.Content`, so an app-specific cell override (sizing a row-actions menu, a copy button rendered inside a cell) can actually reach the table — previously there was no way to apply one through `ListPanel`.

## 2.11.0

### Minor Changes

- 57d3553: `DataTable` gains a compact "list table" surface so a plugin repo with no Tailwind build of its own (e.g. compute) can build a list page that looks like the rest of the product, and staff-portal's own `ListTable` can be refactored to consume the shared piece instead of duplicating it.
  
  `DataTable.Content` and `DataTable.ColumnHeader` add `density?: 'default' | 'compact'`. Omitting it, or passing `'default'`, renders exactly as before. `'compact'` applies a sticky uppercase header on new `--table-header-background` / `--table-header-foreground` tokens, dense borderless rows, and swaps the sort indicator for a dual-caret icon; the existing `*ClassName` props still merge on top and win. `DataTable.Content` also gains `onRowClick`, which skips clicks on links, buttons, checkboxes, form controls, and the row-actions menu — no DOM-walking required in the caller.
  
  `DataTable.ListPanel` is the card itself: an optional search row (uncontrolled, or driven externally via `search={{ value, onChange }}` for server-side search), an optional `toolbar` slot, a loading skeleton, and `density="compact"` content, all inside card chrome. It renders inside `DataTable.Client` / `DataTable.Server` like every other `DataTable.*` part. Pagination is a deliberate sibling, not part of the panel — render `DataTable.ListPagination` below it, which adds the page-size selector, row-count summary (`resourceLabel` appends "organizations", etc.), `hideWhenSinglePage`, and a `labels` prop, since this package ships no i18n of its own.
  
  `SECTION_CARD_CHROME`-style card shadows also start rendering: `--section-card-shadow`, referenced by consumers via `shadow-(--section-card-shadow)` but never previously defined, now aliases the existing `--shadow` token.

## 2.10.0

### Minor Changes

- 0507fe3: Assistant chat history can archive chats and confirm deletes. All new props are optional; hosts that pass none of them see no change.
  
  - `ChatSummary` gains `archived?: boolean`.
  - `AssistantWorkspace` and `HistoryPanel` accept `onArchiveChat`, `onUnarchiveChat`, and `confirmDelete`.
  - When `onArchiveChat` is passed, the history panel lists active chats by default and adds an "Archived" toggle next to the search input that switches to archived chats. Search applies within the current view, and each view has its own empty state. Active rows gain an archive action. Archived rows gain an unarchive action (`onUnarchiveChat`) and keep delete. Without `onArchiveChat`, the `archived` flag is ignored and no archive UI renders.
  - `confirmDelete` opens a dialog warning that the delete can't be undone, and calls `onDeleteChat` only after the user confirms.
  - `HistoryPanelProps` is now exported.

## 2.9.1

### Patch Changes

- 27f6760: Fix SettingsNavItem `asChild` so a router Link can own the element, and size SettingsNav items at `text-xs` (13px) to match the app nav. `cva` stays private; the danger icon reads `data-variant`. CardSaveBar's live region wraps only the status text so Cancel/Save are not re-announced.

## 2.9.0

### Minor Changes

- bbde128: Card gains layout variants so dashboards and settings pages can be built without overriding its padding at every call site. `CardField`, `CardFieldLabel`, and `CardFieldValue` add a definition row for sectioned settings cards: two equal columns from the `sm` breakpoint (stacked below) so labels, values, and inline inputs share one midline down the card and across neighbouring cards. Rows inset themselves with margin rather than padding, so the divider between rows runs only as wide as the content while the header divider still spans the card.
  
  The root now publishes `--card-px` / `--card-py` (equal per size: 1rem for `sm`, 1.5rem for `md`) and takes `size` (`sm` | `md`) to scale the whole card's inset at once; rows rendered inside a card can use `px-(--card-px)` to line up with the header. A `sectioned` card drops the root padding and gap so each slot owns its own inset and slots are separated by dividers: `CardHeader` takes `size` (`sm` | `md` | `lg`) and `bordered`, `CardFooter` takes `bordered`, and both `CardContent` and `CardFooter` take `padding` (`default` | `x-none` | `none`) for flush lists and tables. `CardAction` places a trailing control in the header alongside the title and description; a title-only header centres the title against the action, while a header with a description top-aligns both. Card no longer renders a drop shadow by default; add `shadow` via `className` if a raised card is wanted. Other defaults are unchanged.
  
  `CardSaveBar` is the save/cancel footer for inline-editable settings cards. Pass `changeCount`, `errorCount`, and `saving` and it renders the live status line ("2 unsaved changes · 1 error must be fixed before saving"), a Cancel button, and a Save button that stays disabled until something has changed and nothing is invalid. Buttons use the `xs` size to match `CardAction` controls in a `size="sm"` card; labels and the status text can be overridden.
  
  Tabs gains `variant="line"` on `TabsList`: underline page tabs with a start-aligned list and a sliding active indicator. The indicator is driven by the Tabs root, so controlled and uncontrolled usage both animate, and it renders inside the link when combined with `TabsLinkTrigger`. Several line tab bars on one page never share an indicator.
- bbde128: SettingsNav is a compact inset settings list for configuration pages: a SETTINGS eyebrow, icon items with an active fill, optional error indicators, Soon badges, and a danger item. It is separate from the app-chrome NavMenu / sidebar primitives. Items have a visible primary-tinted hover (text, icon and background) that steps up to the active fill.

### Patch Changes

- bbde128: Picker triggers (`DatePicker`, `TimeRangePicker`, etc.) now use `rounded-lg`, matching `Input`, `Select`, and `Autocomplete`. Previously they inherited the shadcn Button's `rounded-md`.
- bbde128: `SelectTrigger` no longer renders a resting drop shadow, matching `Input`. The focus shadow is unchanged.
- bbde128: `Textarea` no longer renders a resting drop shadow, matching `Input`. The focus shadow is unchanged.

## 2.8.0

### Minor Changes

- a354fef: Switch now shows its state as a glyph: a cross when off, a check when on, drawn inside the thumb. Previously on and off were carried only by the thumb's position and the track's colour, which is easy to misread at a glance — particularly on a dense settings page where several switches sit in a column.
  
  The control grows from 32×18px to 44×24px, and the thumb from 16px to 20px, so a 12px glyph reads as a glyph rather than a smudge. Anything laying switches out in a tight row may need a look. The glyphs are decorative and marked `aria-hidden`; assistive tech still reads state from `role="switch"` and `aria-checked`, which are unchanged.

## 2.7.0

### Minor Changes

- b4d84c1: Logs detail summarises the client from the User-Agent header. When an HTTP entry carries a `user_agent` label (or `http_user_agent`, `useragent`, `ua`, `http.user_agent`), the Request section gains a Client row with a device icon and a short summary such as "Chrome 128 on macOS", "Safari 17 on iOS 17.5.1", or "curl 8", with the raw header underneath and a copy button.
  
  `parseUserAgent(raw)` and `logUserAgent(labels)` are exported, along with the `ParsedUserAgent` and `UserAgentDevice` types. The parser is deliberately small and dependency-free: mainstream browsers and their forks, mobile and desktop platforms, common CLI and SDK clients, and self-declared bots and probes.

## 2.6.0

### Minor Changes

- b6e10b6: Bring the logs explorer closer to a Vercel-style log view: column sizing, custom columns, accurate loading, relative time presets, a timeline histogram, and a tighter detail header.
  
  Built-in columns hug Time/Status, cap Host/Resource, and let Path fill the leftover width so consumers do not need CSS overrides. `host` is a first-class column, and a column object can sit next to a built-in id for anything else. Loading draws one skeleton cell per column (real row height) and a filter-sidebar skeleton while facets are empty. The unlabeled LOG badge uses solid muted styling so it stays readable in light mode.
  
  The time-range control now leads with relative presets ("Last 30 minutes" … "Last 7 days") and shows the preset name in the trigger instead of a truncated absolute range; the absolute picker stays as the escape hatch. `LogTimeRange` gains an optional `preset` key, with `LOG_TIME_PRESETS`, `resolveLogTimeRange` (slide a preset window to now before refetching), and `logTimeRangeLabel` exported. The picker also highlights the preset carried on a hydrated value.
  
  `Logs.Timeline` (included in `Logs.Explorer`) renders a histogram of log volume across the range and highlights the selected row's bucket. Pass server-side counts through the new `histogram` prop on `Logs.Root`; without it, loaded entries are bucketed client-side (`histogramFromEntries`).
  
  The detail panel overlays the table and can be dragged wider (never below 400px). Its header puts the HTTP status chip inline with the title and shows an absolute timestamp with the detailed tooltip, so the meta row no longer wraps or collapses. The Request section breaks the query string out into a "Search params" list, and the Status column reads status-then-method so the numbers line up.
  
  Empty and error states render as centred in-table messages instead of a bare red line: the error keeps `role="alert"`, shows the raw message in a code chip, and offers Retry when `onRefresh` is set; the empty state offers Clear filters when a filter or search is active. Only one of loading, error, or empty renders at a time, and a failed refresh with rows already on screen keeps the rows and shows a slim banner above them instead of replacing them. Unknown column ids are skipped with a development warning rather than crashing the table.
  
  HTTP method, path, and status also fall back to Envoy/OTEL stream labels when the log Body is empty. `logRequestHost` picks the Host cell: an explicit `host` label, then `requested_server_name` / `x_forwarded_host`, then `authority`, then `resource_name`. Client-side search (`filterEntries`, `searchableLogText`) matches the line and those displayed access-log fields only, not every label. Fixtures include a sanitised staging ALB `query_range` (`albQueryRangeFixture`).

## 2.5.0

### Minor Changes

- 2fbce77: Add a shared motion token layer and apply it across components.
  
  Easing curves and durations now live in one place (`motion.css` for CSS, `EASE`/`DURATION` from the package entry for Motion), so animation stays consistent. Buttons and other pressable elements now react to a press, tooltips and popovers open faster and scale from their trigger instead of the centre, and drawers use a dedicated curve. A `prefers-reduced-motion` fallback removes movement while keeping fades.

## 2.4.0

### Minor Changes

- 9ff3f19: data-table: preserve page and selection across data changes
  
  `createDataTableStore().setData()` previously reset `pageIndex` to 0 and
  cleared `rowSelection` on every call. Any consumer whose `data` prop
  changes from a background source — a websocket, a K8s watch, a polling
  query — threw the reader back to page 1 on every update.
  
  `setData` now clamps `pageIndex` into range instead of resetting it, and
  prunes `rowSelection` against surviving rows when a custom `getRowId` is
  supplied. Without a custom `getRowId`, TanStack falls back to array-index
  ids, which are meaningless across a data change, so selection is still
  cleared in that case.
  
  The store's clamp alone was not enough: TanStack Table's client-mode
  pagination runs its own `autoResetPageIndex` on every row-model recompute
  and, left at its default, reset `pageIndex` back to 0 itself a tick after
  `setData` ran — undoing the clamp and, because that reset routes through
  `onPaginationChange` into the store's pagination handler, clearing
  `rowSelection` along with it. Client tables now pass
  `autoResetPageIndex: false` so the store's decision is the one that
  actually reaches the UI; TanStack's row-selection feature has no
  equivalent auto-reset of its own, so no second opt-out was needed there.
  
  Filter and search changes still reset the page — those are user
  actions, not background updates.
  
  Two notes for upgraders:
  
  - If a table swaps datasets without remounting (e.g. a route param change
    where the provider is not keyed), it now lands on the clamped page
    rather than page 1. Key the table on the dataset id if a reset is wanted.
  - `getRowId` is captured once at store creation. This is correct for
    module-level functions; an inline closure whose identity carries meaning
    will not be picked up on re-render.

## 2.3.2

### Patch Changes

- 7a53743: GroupedTable was slicing rows to TanStack's default page of 10, so later groups (Notes, Platform Core, Other) rendered as open headers with no rows. Show every filtered row, and animate group open/close with Motion height:auto instead of Radix CollapsibleContent so later groups cannot measure as 0px height.

## 2.3.1

### Patch Changes

- 190ca39: Fix GroupedTable last-group rows collapsing to height 0 on mount, and stop open group headers from stacking a bottom border on the first data row.

## 2.3.0

### Minor Changes

- 702b054: Add nav group badges, sticky sidebar footer, expand-on-hover polish, and Storybook coverage for nested service categories

## 2.1.0

### Minor Changes

- 10a86f1: Add a DateTime display with the shared UTC / timezone / relative tooltip, and use it for log table date hovers.
- a00d726: Add compound Logs primitives for Loki/OTEL log explorers, including filters, a dense table, and a detail panel.

## 2.0.0

### Major Changes

- 76026ae: Upgrade TanStack Table to v9 and Motion to v13. Both are declared peer dependencies, so the peer ranges move and this is a breaking release.
  
  ## `@tanstack/react-table` `>=8.21.3 <9` → `>=9 <10`
  
  **Action required if you write your own column definitions.** TanStack Table v9 made features opt-in and threaded a `TFeatures` generic through every public type. `ColumnDef`, `Row`, `Cell`, `Column`, `Table` and `HeaderGroup` all take the feature set as their **first** type argument.
  
  This package exports the feature set it builds tables with, so you can reference it directly instead of constructing your own:
  
  ```diff
  - import type { ColumnDef } from '@tanstack/react-table'
  + import type { ColumnDef } from '@tanstack/react-table'
  + import type { DataTableFeatures } from '@datum-cloud/datum-ui/data-table'
  
  - const columns: ColumnDef<User, unknown>[] = [ ... ]
  + const columns: ColumnDef<DataTableFeatures, User, unknown>[] = [ ... ]
  ```
  
  The same applies to any `Row<User>`, `Cell<User, unknown>` or `Table<User>` annotation in your own code — add `DataTableFeatures` as the first argument.
  
  **`TData` is now constrained.** v9 declares `TData extends RowData`, where `RowData` is `Record<string, any> | Array<any>`. Row types that were previously `unknown` or a primitive no longer type-check; use an object type.
  
  Component props are otherwise unchanged — `DataTable`, `GroupedTable`, `useDataTableClient`, `useDataTableServer` and every sub-component keep the same names, options and behaviour, and still take a single `<TData>` parameter. The feature generic is resolved internally rather than pushed onto your call sites.
  
  Internally the tables moved from `useReactTable` to `useTable` with an explicit feature set (`columnFiltering`, `columnSizing`, `columnVisibility`, `globalFiltering`, `rowPagination`, `rowSelection`, `rowSorting`), so unused v8 features no longer ship in the bundle. The `getCoreRowModel` / `getSortedRowModel` / `getPaginationRowModel` / `getFilteredRowModel` options are gone — the row models are registered on the feature set instead.
  
  `useTableInstance` and `useTableInstanceOrNull` now return v9's `ReactTable` type rather than `Table`. `ReactTable` is `Omit<Table, 'store'>` plus a reactive store, so any code that only reads rows, columns and state is unaffected.
  
  ## `motion` `>=12 <13` → `>=13 <14`
  
  No API change. Motion 13 drops `@emotion/is-prop-valid` as an optional dependency in favour of explicit injection, which only affects Styled Components and Emotion users. This package styles with Tailwind, and all `motion` / `AnimatePresence` usage is unchanged.
  
  If you use a CSS-in-JS library alongside Motion, either provide `@emotion/is-prop-valid` through `MotionConfig` or let the styling library own DOM prop forwarding.
  
  ---
  
  All 1016 tests pass, lint reports 0 errors, and build and typecheck are green across every workspace package.

## 1.8.0

### Minor Changes

- 993667c: Refresh dependencies across the workspace. No component API changed and no peer range moved, so this is a drop-in upgrade.
  
  **No action required.** Every bump below lands inside the existing peer ranges — `ai` stays `>=7 <8`, `nuqs` stays `>=2 <3`, `lucide-react` stays `>=1 <2`, and so on. If you are already on a supported version you do not need to change anything.
  
  Runtime dependency:
  
  - `isomorphic-dompurify` `3.21.0` → `3.22.0`.
  
  Peer-facing packages, all patch- or minor-level within their current ranges:
  
  - `ai` `7.0.48` → `7.0.66`, `nuqs` `2.9.4` → `2.9.6`, `sonner` `2.0.7` → `2.0.8`.
  - `@tiptap/*` `3.29.2` → `3.30.1` — character-count, link, placeholder, underline, react, starter-kit.
  - `@conform-to/react` and `@conform-to/zod` `1.20.2` → `1.21.0`.
  - `lucide-react` `1.28.0` → `1.31.0`, `react-hook-form` `7.84.0` → `7.85.0`, `react-dropzone` `20.0.0` → `20.1.0`, `js-yaml` `5.2.3` → `5.3.0`.
  
  Security — transitive pins raised in `pnpm-workspace.yaml`:
  
  - `brace-expansion` `1.1.17` → `1.1.18` on the `>=1.0.0 <1.1.17` line, clearing the remaining GHSA HIGH on the 1.x copy.
  - `postcss` `8.5.25` → `8.5.26` and `next` `16.2.12` → `16.3.1`.
  
  Tooling, with no effect on consumers: `@antfu/eslint-config` `9.3.0`, `@eslint-react/eslint-plugin` `5.18.6`, `eslint` `10.8.1`, `@changesets/cli` `3.0.0`, `turbo` `2.10.10`, Storybook `10.5.8`, `@rsbuild/core` `2.1.13`, and pnpm `11.22.0`.
  
  **TypeScript stays on 6.0.3.** TypeScript 7.0 ships without a public programmatic compiler API, and `typescript-eslint@8` declares peer `typescript >=4.8.4 <6.1.0`, so TS 7 breaks linting for the whole workspace. Renovate is now capped at `<7` until the API lands in TS 7.1.
  
  All 1016 tests pass; lint reports 0 errors, unchanged from `main`.

## 1.7.1

### Patch Changes

- 0481e3e: fix(autosearch): keep the no-results indicator icon inside the input

  The no-results `AlertCircle` was rendered as the `Tooltip`'s direct child. `Tooltip` wraps its children in a `relative inline-flex` span, which (a) is static/in-flow — so the icon dropped below the full-width input — and (b) re-anchored the icon's `absolute` positioning to that ~0-size wrapper. The result was an icon rendering below-left of the input and getting clipped inside dialogs.

  The `absolute` positioning now lives on a bare span that is a direct child of the input's `relative` container (matching the loading spinner), with `Tooltip` wrapping only the icon. The indicator sits at the input's right edge again, with the message on hover.

## 1.7.0

### Minor Changes

- 2df7062: Refresh runtime dependencies and raise the `js-yaml` peer floor past a known advisory.

  **Action required if you depend on `js-yaml`.** The peer range moves from `>=5 <6` to `>=5.2.2 <6`. Versions `5.0.0` through `5.2.1` carry a HIGH advisory, and the old floor allowed them. If you pin `js-yaml` below `5.2.2` you will now see a peer warning — upgrade to `5.2.2` or later.

  **`react-dropzone` support widened to v20.** The peer range moves from `>=15 <16` to `>=15 <21`, so v15 through v20 are all accepted. This is additive — if you stay on v15 nothing changes. v20 adds an `AcceptGroup[]` form for `accept` alongside the existing object form, and `Dropzone`'s auto-generated caption now handles both.

  Everything else here is a patch- or minor-level bump within existing ranges and needs no action:
  - **16 Radix primitives** — avatar, checkbox, collapsible, dialog, dropdown-menu, hover-card, label, popover, radio-group, select, separator, slot, switch, tabs, tooltip, visually-hidden. `@radix-ui/react-slot` lands on `1.3.3`, clearing the RSC regression present in `1.3.1`/`1.3.2`.
  - `isomorphic-dompurify` `3.18.0` → `3.21.0`, which clears the transitive `dompurify` advisories.
  - `lucide-react` `1.21.0` → `1.28.0`, `recharts` `3.8.1` → `3.10.1`, `@tanstack/react-virtual` `3.14.3` → `3.14.9`, `motion` `12.40.0` → `12.43.0`, `nuqs` `2.8.9` → `2.9.4`, `react-hook-form` `7.80.0` → `7.84.0`, `leaflet.fullscreen` `5.3.1` → `5.3.3`.
  - Editor and form stacks: `@tiptap/*` `3.27.1` → `3.29.2`, `@conform-to/react` and `@conform-to/zod` `1.19.4` → `1.20.2`, `@hookform/resolvers` `5.4.0` → `5.7.1`, `ai` `7.0.0` → `7.0.48`.

  No component API changed. All 1016 tests pass.

## 1.6.1

### Patch Changes

- c3bb8d0: Fix `ModelSelector` overflowing the viewport when many models are listed. Cap the menu height to available space, scroll only the model list, and keep the Effort section pinned at the bottom.

## 1.6.0

### Minor Changes

- 297f74a: Add two optional host slots to `AssistantWorkspace`, both prep for migrating cloud-portal onto the shared assistant:
  - `sidebarHeader` — forwarded to the history panel and rendered above the search input, so a host can name the scope its saved chats belong to (cloud-portal shows the current project).
  - `renderToolOutput` (on `AssistantConfig`) — renders a completed tool call inline, in message order. Tool calls are invisible by default; a host opts a specific tool into rendering UI from its output (cloud-portal turns an `openSupportTicket` result into a button).

  Both are purely additive — hosts that omit them render exactly as before, so staff-portal needs no change.

## 1.5.0

### Minor Changes

- fe5921a: Add the `assistant` feature (`@datum-cloud/datum-ui/assistant`): a props-driven AI assistant workspace plus composable pieces (conversation, composer, message rendering, turn rail, history) and an `AssistantConfig` context for host-specific copy, models, tool labels, and link rendering. Host apps own state and transport and feed the workspace via props, so staff-portal and cloud-portal share one presentational layer.

## 1.4.0

### Minor Changes

- f82947b: Broad correctness and hardening pass across the component library:
  - Fixed bugs across base and feature components: button sizing, alert dismissal,
    responsive dropdown/popover handlers and modal default, sidebar state, multi-select
    selection, autocomplete/autosearch, tag-input, transfer, input-number, task-queue
    scheduling/timeout/reload, date-time pickers, grid gutters, code-editor YAML precision,
    rich-text editor, and data-table.
  - Fixed form data integrity: multi-step value merging, adapter type preservation, and
    dirty-state detection for Date/Map defaults.
  - Fixed the map module (listener leaks, crash paths) and place-autocomplete refetch loop.
  - Fixed theming/no-flash scripts and shared hooks (copy-to-clipboard, debounce, breakpoint).
  - Tightened peer dependency ranges to the tested majors (e.g. react-day-picker v10);
    consumers on older majors should verify.
  - Internal: split oversized modules, removed the legacy picker family, added import-layering
    enforcement, an export generator, and coverage/test gates.

## 1.3.2

### Patch Changes

- 22b1506: Fix `ResponsiveDropdown` closing when the window loses focus. `@radix-ui/react-menu` ≥2.1.17 closes menus on window blur, which unmounted dropdown content whenever the native file picker opened (or the user switched apps to drag a file in) — silently breaking flows like the DNS record import dropzone. The desktop variant now renders a Radix Popover, which keeps the same anchored dropdown UX without the blur-close behavior and is the correct semantics for the arbitrary interactive content this component hosts.

## 1.3.1

### Patch Changes

- f760a10: If the dialog content was scrollable it would scroll into and past the footer.

## 1.3.0

### Minor Changes

- a2466e4: Upgrade `@stepperize/react` to v7 and refactor the stepper to its redesigned API.

  v7 is a ground-up API redesign, deferred from the dependency-update sweep. The
  internal refactor remaps the removed v6 surface (`stepper.lookup.*`,
  `stepper.state.current.data.id`, per-step `metadata`) onto the v7 instance
  (`current`, `index`, `isFirst`/`isLast`, `goTo`, flow `data`) and the new
  array-based `defineStepper(steps)` / `Provider` model.

  Consumer-facing changes for the bare `Stepper` (the `FormStepper` API is
  unchanged):
  - `Stepper.Provider` prop `initialStep` → `defaultStep` (and `initialMetadata`
    → `defaultData`).
  - The render-prop `methods` is now the flat v7 instance: use `methods.current.id`,
    `methods.next()/prev()/goTo()`, and `methods.isFirst`/`methods.isLast` instead
    of the old `methods.state.*` / `methods.navigation.*`.

### Patch Changes

- a2466e4: Update dependencies and apply a security fix.
  - Override `undici` to `^7.28.0` to resolve a critical CRLF Injection
    vulnerability (pulled in transitively via jsdom, test-only).
  - Apply open Renovate updates: `@radix-ui/*` primitives, storybook 10.4.6,
    `@types/react`, tsdown, `@rsbuild/core`.
  - Bump remaining minor/patch deps: `@tiptap/*` 3.27, react-hook-form,
    `@conform-to/*`, `@tanstack/react-virtual`, lucide-react,
    isomorphic-dompurify, tailwindcss 4.3.1, eslint, vitest, turbo.
  - Upgrade `js-yaml` to v5 (now imported via flat named exports; peer range
    widened to `>=4.1.1`).
  - Bump the pinned package manager to pnpm 11.8.0.

## 1.2.0

### Minor Changes

- eb8bb48: GroupedTable: align header/body/cell styling with `data-table`, restyle the group band as a muted section header (subtle fill, matching the column header), and drop cell truncation. Adds slot-level `className` overrides mirroring data-table — `tableClassName`, `headerRowClassName`, `headerCellClassName`, `groupHeaderClassName` (`string | (group) => string`), `bodyClassName`, `rowClassName` (`string | (row) => string`), `cellClassName` (`string | (cell) => string`), and `toolbarClassName`.

## 1.1.0

### Minor Changes

- 36b0835: GroupedTable: full data-table parity — sortable column headers, checkbox multi-select, per-row action menus, search, and loading/empty states, while keeping collapsible banded groups. Reuses data-table's selection column, column header, row actions, and search matcher.
- 36b0835: Add `GroupedTable` — a reusable collapsible grouped table with TanStack columns aligned across groups and a per-group header `meta` slot.

## 1.0.0

### Major Changes

- fc4f1d8: `EmptyContent` actions now use an `as`-discriminated union that forwards the full `Button`
  (and anchor) prop surface, plus RBAC-friendly `hidden` and `tooltip` props.

  Migration:
  - `type` (action kind) → `as` (`'button' | 'link' | 'external-link'`).
  - `variant: 'default' | 'destructive' | 'outline'` → Button's `type` + `theme`
    (e.g. `destructive` → `type: 'danger'`; `outline` → `theme: 'outline'`).
  - `iconPosition: 'start' | 'end'` → `'left' | 'right'`.
  - New per-action props: `disabled`, `hidden`, `tooltip`, `tooltipSide`, and any other
    `Button` prop (`loading`, `theme`, `block`, …).
  - Disabled `link`/`external-link` actions now render as a plain disabled button (no anchor).

## 0.10.2

### Patch Changes

- f0495ef: Update dependencies across the workspace, including four major upgrades, with the affected components migrated.
  - Minor & patch bumps for ~37 packages (react 19.2.7, recharts 3.8.1, zod 4.4.3, react-hook-form 7.77, motion 12.40, tiptap 3.24, storybook 10.4.1, next 16.2.7, turbo 2.9.16, and others).
  - `@antfu/eslint-config` v8 → v9 and `@eslint-react/eslint-plugin` v3 → v5 (removed the obsolete `react/component-hook-factories` rule override).
  - `fumadocs-mdx` v14 → v15 (Vite/rolldown bundler; no config changes needed).
  - `react-day-picker` v9 → v10: Calendar migrated to the v10 API — `month_grid` classNames key, `startMonth`/`endMonth` navigation props, and `autoFocus`. Behavior is unchanged.

  Compatibility fixes: `recharts` 3.8 chart tooltip key coercion. Test setup gains a jsdom `elementFromPoint` polyfill for tiptap 3.24.

## 0.10.1

### Patch Changes

- 3d0c7b9: Fix `<DataTable.Server>` infinite update loop when paired with `useNuqsAdapter()` or `useNuqsAdapter({})` (no filters configured). The placeholder parsers map used internally when no filter parsers are supplied was rebuilt on every render — including a fresh `parseAsString.withDefault('')` parser instance — which caused `useQueryStates` to re-subscribe and return a new setter ref each render. That ref churn cascaded into an unstable `StateAdapter` and re-fired the URL-write effect in `useServerTable`, producing a "Maximum update depth exceeded" crash on first render of any page that wanted URL-persisted search/pagination without filters.

  Two changes land together:
  - `useNuqsAdapter`: the empty-filters sentinel is now a module-scoped constant, so the parsers reference passed to `useQueryStates` is stable across renders and the returned `StateAdapter` is referentially stable.
  - `useServerTable`: the `stateAdapter` is captured in a ref and dropped from the URL-write `useEffect` deps, as defense-in-depth so a future adapter-stability regression cannot cascade into the same loop.

  Resolves #98.

## 0.10.0

### Minor Changes

- 93b48e7: This release bundles a new Datum logo component family, a `Form.Stepper`
  validation-error fix, a new `AppNavigation` customisation API, an
  adapter-aware zod schema convention used by the demo stories, and a
  routine minor/patch dependency bump.

  ## New — Datum logo at `@datum-cloud/datum-ui/logo`

  Four SVG components under a single `Logo` namespace:
  - `Logo.Flat` — horizontal lockup (D mark + Datum wordmark)
  - `Logo.Stacked` — vertical lockup
  - `Logo.Icon` — standalone D mark
  - `Logo.Text` — "Datum" wordmark only (cropped viewBox)

  Each component accepts a `tone` prop with four values:

  | Tone              | Use case                                                   |
  | ----------------- | ---------------------------------------------------------- |
  | `brand` (default) | Navy text `#0C1D31` + rose mark `#BF9595` — light surfaces |
  | `mono-light`      | Lime mark `#E6F59F` + white text — dark surfaces           |
  | `mono-dark`       | Solid navy — monochrome on light surfaces                  |
  | `white`           | Solid white — photographic / strongly coloured surfaces    |

  Sizing is driven entirely by Tailwind classes (`h-8 w-auto`, `size-12`,
  etc.). Default a11y is `role="img"` + `aria-label="Datum"`; pass
  `decorative` to set `aria-hidden` when the logo sits beside brand text.

  A theme-aware adapter ships separately at `@datum-cloud/datum-ui/logo/themed`
  (`ThemedLogo.{Flat,Stacked,Icon,Text}`). It picks `brand` on light
  theme and `mono-light` on dark theme via `useTheme()`, with a
  `ClientOnly` fallback for SSR safety. Consumers without a theme
  system can use the core `Logo.*` components — no optional peer needed.

  ## Fixed — `Form.Stepper` hid zod validation errors on Next click

  The stepper's `<form>` submit handler did not call
  `markAllFieldsTouched()` the way `Form.Root` does, so the display-touched
  gate kept zod-derived errors hidden — only the autofocus on the first
  invalid input fired. The handler now mirrors `Form.Root`'s logic (with
  the same visible-submitter guard that ignores Conform's hidden
  `__intent__` buttons), so invalid fields surface their messages on the
  Next click.

  ## New — `AppNavigation` `itemClassName` + `activeItemClassName`

  Two optional props on `AppNavigation` (and the underlying `NavMenu`)
  let consumers override the visual treatment of nav-item buttons
  without forking the component:

  ```tsx
  <AppNavigation
    ...
    activeItemClassName="font-bold text-primary border-l-2 border-primary"
  />
  ```

  `activeItemClassName` is appended only when the item is active, so the
  override fires on the actual active leaf only.

  ## Convention — adapter-aware zod required-field schemas

  The demo Form schemas in
  `apps/storybook/stories/features/form/_shared.tsx` document a small
  schema convention that surfaces the same custom message under both
  adapters:

  ```ts
  z.string({ error: "Name is required" }).min(1, "Name is required");
  ```

  Conform's `parseWithZod` strips empty inputs to `undefined` (which
  otherwise yields zod v4's default `"Invalid input"`); RHF's
  `zodResolver` passes `""` through unchanged. The constructor-level
  `error` catches the Conform path; `.min(1)` catches the RHF path.

  ## Chore — dependency bumps

  Routine minor and patch bumps applied across the workspaces via
  `ncu --target minor` (stays within the current major for every
  package). Notable: `pnpm` 10.33.2 → 10.33.4, `turbo` 2.9.6 → 2.9.12,
  `tailwindcss` 4.2.4 → 4.3.0, `next` 16.2.4 → 16.2.6, `react-hook-form`
  7.74.0 → 7.75.0, the `@tiptap/*` family 3.22.5 → 3.23.1, `tsdown`
  0.21.10 → 0.22.0 (pre-1.0 minor — verified the build still passes),
  and `zod` 4.4.1 → 4.4.3.

  Major upgrades intentionally deferred (need individual investigation):
  `pnpm` 10 → 11, `react-day-picker` 9 → 10, `fumadocs-mdx` 14 → 15,
  `@eslint-react/eslint-plugin` 3 → 5.

## 0.9.0

### Minor Changes

- 3a389c4: `CodeEditor` gains an optional `placeholder` prop. Mirrors HTML `<input>` semantics — visible while `value === ''`, hidden as soon as content is entered.

  The `language` prop type widens from the previous 9-value `EditorLanguage` to a new exported `MonacoLanguage` — a literal union of ~70 Monaco built-in language IDs intersected with `(string & {})` so any custom-registered Monaco language ID is accepted while autocomplete is preserved for known ones. `EditorLanguage` is unchanged and still exported for backward compatibility (used by `CodeEditorTabs.format`).

  Both changes are additive — every previously valid call site continues to compile.

- f28c2fc: Adds a unified picker family at `@datum-cloud/datum-ui/picker`: seven opinionated wrappers (`DatePicker`, `DateRangePicker`, `TimePicker`, `TimeRangePicker`, `DateTimePicker`, `DateTimeRangePicker`, `DateRangeTimePicker`) plus the underlying primitives (`Picker.Root`, `Picker.Trigger`, `Picker.Content`, `Picker.Calendar`, `Picker.TimeInput`, `Picker.Presets`, `Picker.Footer`, `Picker.TimezoneIndicator`, `Picker.TimezoneSelect`).

  The new family covers every realistic combination of date and time selection through a single mental model: native `Date` for date-only modes, `"HH:mm"` strings for time-only modes, and UTC ISO strings paired with a `timezone` prop for time-bearing modes. Range-mode `onChange` may include a `preset` key when the value came from a preset click - useful for URL hydration.

  Helpers exported alongside: `formatPickerValue`, `isoToZonedDate`, `zonedDateToIso`, `getBrowserTimezone`, `formatTimezoneLabel`, `formatTimeLabel`, `parseTimeString`, `dateToYYYYMMDD`, `isValidTimeString`, plus the `usePickerContext` hook for primitive composition.

  The change is purely additive. Existing `@datum-cloud/datum-ui/date-picker`, `@datum-cloud/datum-ui/date-time-picker`, and `@datum-cloud/datum-ui/time-picker` exports are unchanged in this release; they will become adapter shims with a development-only `@deprecated` warning in a follow-up minor release before the eventual `1.0.0` removal. See `picker-migration.mdx` for the full upgrade path.

### Patch Changes

- 3a389c4: Bump `embla-carousel-react` from `^8` to `^8.6.0` and `input-otp` from `^1` to `^1.4.2` (renovate-flagged within-major range tightening; no behavior change for consumers already on the prior ranges).
- 3a389c4: Fix unstyled `Calendar` in consumer Tailwind v4 builds. The `@source` glob in `dist/styles/root.css` was previously `../*.mjs` (single-star, top-level only) and missed per-export bundles in subfolders like `dist/<name>/index.mjs`. Switched to recursive `../**/*.mjs` so every shipped chunk is scanned and its utilities emitted.
- f28c2fc: `CalendarDatePicker`, `DateTimePicker`, `TimePicker`, and `TimeRangePicker` are now thin adapter shims that delegate to the new unified `@datum-cloud/datum-ui/picker` family. Public APIs are unchanged - every existing prop, value shape, and `onChange` envelope is preserved by the shim, and each legacy test suite passes against its shim unchanged (with one mechanical update: `getByRole('button')` -> `getByRole('combobox')` to match the new picker trigger's improved ARIA semantics).

  In development builds, each legacy component logs a one-time `console.warn` pointing at the replacement and the migration guide. The warning is silent in `production` and `test` builds.

  The shims will remain through `0.10.x`. The legacy directories (`calendar-date-picker/`, `date-time-picker/`, `time-picker/`, `time-range-picker/`, `date-picker/`) are scheduled for removal in `1.0.0`, at which point importers will need to switch to `@datum-cloud/datum-ui/picker`. See `picker-migration.mdx` for the full upgrade path.

  Two new picker primitives ship alongside to support legacy DateTimePicker UX: `Picker.TimeInputField` (typeable HH:mm input, distinct from the slot-dropdown `Picker.TimeInput`) and a `variant` prop on `Picker.TimezoneIndicator` (`'full'` default, `'compact'` for bare-name display). The `DateTimePicker` wrapper gains `timeInputMode` and `timezoneIndicatorVariant` props to drive these.

## 0.8.1

### Patch Changes

- abd07f0: Bump `cmdk` dependency floor from `^1` to `^1.1.1`. Within-major range tightening; no behavior change for consumers already on `^1`.
- abd07f0: Bump `date-fns` peer dependency floor from `>=4` to `>=4.1.0`. v4.1.0 is additive (time-zone support in `format`/`formatISO`/`formatISO9075`/`formatRelative`/`formatRFC3339`, plus `constructFrom` null-arg bugfix). Within-major range tightening; no breaking change.
- 45e1024: Fix Tailwind v4 CSS resolver recursion on the `@datum-cloud/datum-ui/nprogress` import.

  **Problem**

  Consumers importing `@datum-cloud/datum-ui/nprogress` from a Tailwind v4 stylesheet could hit:

  ```
  [@tailwindcss/vite:generate:build] Exceeded maximum recursion depth while
  resolving `nprogress/nprogress.css` in
  `.../node_modules/@datum-cloud/datum-ui/dist/nprogress`
  ```

  The shipped `dist/nprogress/nprogress.css` began with `@import 'nprogress/nprogress.css';` to pull in the upstream nprogress library styles. Under certain `node_modules` layouts, Tailwind v4's CSS resolver interpreted that bare specifier as colliding with the file's own containing directory (`.../nprogress/nprogress.css`) and recursed into itself.

  **Fix**

  Inline the upstream nprogress@0.2.0 base styles directly into `src/components/features/nprogress/nprogress.css`. The custom theme overrides (`--color-primary` bar, spinner, peg) are preserved below the inlined base. Visual output is unchanged.

  No API changes — consumers keep `@import '@datum-cloud/datum-ui/nprogress'` as-is.

## 0.8.0

### Minor Changes

- 8f3aec8: Promote timezone-to-UTC timestamp helpers into the public `/utils` subpath.

  **Added**
  - `toUTCTimestampStartOfDay(date, timezone)` — returns Unix timestamp (seconds) for the start of a day in the given IANA timezone.
  - `toUTCTimestampEndOfDay(date, timezone)` — returns Unix timestamp (seconds) for the end of a day in the given IANA timezone.

  Both functions are ported verbatim from cloud-portal's vendored `app/modules/datum-ui/utils/timezone.ts`. Consumers can now import them from `@datum-cloud/datum-ui/utils`:

  ```ts
  import {
    toUTCTimestampEndOfDay,
    toUTCTimestampStartOfDay,
  } from "@datum-cloud/datum-ui/utils";
  ```

  No breaking changes.

## 0.7.0

### Minor Changes

- f9b4cb4: Sync behavior and primitives that landed in cloud-portal's vendored `app/modules/datum-ui/` fork between March and April 2026.

  **Added**
  - `useBreakpoint` hook returning `'mobile' | 'tablet' | 'desktop'` tier (SSR-safe, matchMedia-backed).
  - `MobileSheet` base primitive — bottom-sheet wrapper around `Sheet` for mobile UX.
  - `ResponsiveDropdown` base primitive — `DropdownMenu` on desktop/tablet, `MobileSheet` on mobile.
  - `RichTextEditor` feature component (compound API: `RichTextEditor.Toolbar`, `.Bold`, `.Italic`, `.Underline`, `.Strike`, `.Link`, `.Content`, `.CharacterCount`) with TipTap 3.x as optional peer deps.
  - `RichTextContent` read-only renderer with DOMPurify sanitization.
  - Optional Canela font export at `@datum-cloud/datum-ui/styles/canela` (opt-in; default stack is system sans).
  - Mobile long-press tooltip support via `TouchTooltipBubble` (500ms press → show, 1500ms auto-dismiss).
  - `ResponsivePopover` base primitive — `Popover` on desktop/tablet, `MobileSheet` on mobile. Honors `InSheetContext` to avoid sheet-in-sheet stacking.
  - `InSheetContext` / `useInSheet` helper exported from `@datum-cloud/datum-ui/mobile-sheet` — lets nested responsive components detect when they're already inside a sheet and stay as popovers.
  - `MultiSelect` feature component (ported from cloud-portal) with responsive overlay support.

  **Changed**
  - `PageTitle` — title now uses `font-title text-3xl leading-none`, description gains `max-w-2xl`, title span exposes `data-e2e="page-title"`.
  - `TagsInput` — new optional props `delimiters`, `normalizer`, `validator` (Zod); auto-confirms pending input on blur. Defaults preserve existing behavior.
  - `Form.Dialog` — new optional `showHeaderClose` prop (default `true`); passing `false` disables the header close (X).
  - `Form.Field` — label row now uses `items-start` (visual alignment change — multi-line labels now top-align with help icon). New optional `showErrors` prop (default `true`). Help-icon tooltip now wraps responsively on narrow viewports (`w-[calc(100vw-2rem)] sm:w-auto sm:max-w-xs`).
  - `TimeRangePicker` — renders inside `MobileSheet` on mobile viewports; existing Popover behavior preserved on tablet/desktop.
  - `Tooltip` — `TooltipContent` gains `max-w-[calc(100vw-2rem)]` so narrow viewports don't clip long messages.
  - `TaskQueueDropdown` now uses `ResponsiveDropdown` — renders as a bottom sheet on mobile with a "Tasks" title; keeps the desktop dropdown layout (384px fixed width) on ≥768px viewports. `TaskPanelHeader` is hidden on mobile. Upstream's `summaryRenderContent` feature is preserved.
  - `ResponsiveDropdown` gains optional `responsive?: boolean` prop (default `true`) and honors `InSheetContext` — nested instances inside a `MobileSheet` automatically stay as dropdowns to prevent sheet-in-sheet stacking.
  - Popover/dropdown consumers are now responsive by default. Each gains optional `responsive?: boolean` (default `true`) and `sheetTitle?: string` props. Desktop behavior unchanged. Affected: `Combobox`, `Autocomplete`, `Autosearch`, `CalendarDatePicker`, `DateTimePicker`, `MoreActions`, `RichTextEditor` link toolbar, `AbsoluteRangePanel` (TimeRangePicker internal, context-suppressed), `DataTable` row actions and checkbox/select filter popovers.
  - Option-picker components (`Autocomplete`, `MultiSelect`, `Autosearch`, `CheckboxFilter`) now share an internal engine (`useOptionPicker` + `OptionList`) that owns search filtering, keyboard navigation, empty/creatable rows, and virtualization. No public API changes — the refactor is internal and behavior-preserving.
  - `CalendarDatePicker` internally decomposed into 5 focused files (types, hook, header, presets, trigger + composition root). No public API changes — 901 lines → 170-line composition root.
  - `MoreActions` action shape renamed: `action` property → `onClick` for consistency with `DataTable`'s `ActionItem<TData>`. Shared `ActionRow` component extracted; consumed by both `MoreActions` and `DataTable` row actions.
  - `CheckboxFilter` (data-table) is now a thin adapter over `MultiSelect`. Visually matches MultiSelect's badge trigger. No public API change to `FilterCheckboxProps`.
  - `CalendarDatePicker` and `DateTimePicker` share a `useDateConstraints` hook for minDate/maxDate/disablePast/disableFuture constraint derivation (internal, no API change). `DateTimePicker` gains optional `disablePast`/`disableFuture` props.
  - `TimePicker` upgraded from native `<input type="time">` to a scrollable time-slot dropdown (ResponsivePopover + OptionList). Breaking: `step` prop is now in minutes (default 15); native mobile time picker replaced by MobileSheet with time slots.

  **Removed**
  - `Combobox` is removed. Migrate to `Autocomplete` — the APIs overlap for the common case (`options`, `value`, `onValueChange`, `placeholder`, `disabled`). `Autocomplete` additionally supports option grouping, virtualization, custom rendering, and creatable items. `Form.Combobox` continues to work (now wraps `Autocomplete` internally).

  **Dependencies**
  - New optional peer deps: `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-underline`, `@tiptap/extension-character-count`, `@tiptap/extension-placeholder` (all `>=3`, required only if consuming `RichTextEditor`).
  - New runtime dep: `isomorphic-dompurify` (required by `RichTextContent` sanitization).

## 0.6.1

### Patch Changes

- 48e2240: Tighten peer and dependency version ranges following upstream patch releases.
  - `@hookform/resolvers`: `^5` → `^5.2.2`
  - `class-variance-authority`: `^0.7` → `^0.7.1`

  Transitive updates via the inlined shadcn primitives:
  - `@types/geojson`: `^7946` → `^7946.0.16`
  - `@types/leaflet.fullscreen`: `^3` → `^3.0.3`

## 0.6.0

### Minor Changes

- a15efc6: Add pluggable form adapter system supporting Conform.js and React Hook Form

  The form system now uses a pluggable adapter architecture, allowing consumers to choose between Conform.js and React Hook Form as their form library backend.

  **New exports:**
  - `@datum-cloud/datum-ui/form/adapters/conform` - Conform.js adapter (existing behavior)
  - `@datum-cloud/datum-ui/form/adapters/rhf` - React Hook Form adapter (new)

  **Migration:** Wrap your app root with the adapter provider:

  ```tsx
  import { ConformAdapter } from "@datum-cloud/datum-ui/form/adapters/conform";

  function App() {
    return (
      <ConformAdapter>
        {/* existing Form.Root usage unchanged */}
      </ConformAdapter>
    );
  }
  ```

  All existing `Form.*` component APIs remain unchanged. The adapter is selected once at the app level.

## 0.5.0

### Minor Changes

- db5b71d: Add CodeEditor and CodeEditorTabs components - Monaco-based code editor with VS Code UX, dual-format JSON/YAML support, and form integration

## 0.4.0

### Minor Changes

- ce285b3: Expose Avatar component in base components

  This change makes the Avatar component available for import from the main package. The Avatar component provides a user profile picture display with fallback support for initials.

## 0.2.0

### Minor Changes

- 270228f: Overhaul CSS architecture: consumers now own their Tailwind setup. Remove DatumProvider in favor of direct ThemeProvider usage. Theme tokens moved from .theme-alpha scoping to :root/.dark. Remove tw-animate-css and tailwind-scrollbar-hide from package deps. Add ./styles export with "style" condition for PostCSS compatibility.
- 270228f: Add per-component subpath exports so consumers only install peer deps for components they use (e.g. `@datum-cloud/datum-ui/button`). Includes 50 component entries, grouped exports for date-picker/map/dropzone/chart/form, and updated docs/storybook imports.
- dae5ade: Complete restructure of the datum-ui package from a flat component library into a scalable monorepo-based design system with a two-layer architecture (shadcn primitives + datum components), full test suite, Storybook explorer, and Fumadocs documentation site
- dae5ade: Add Typography component (Title, Text, Paragraph, Link, List, Blockquote, Code), Map docs and Storybook stories
- 99e72fd: Ship uncompiled CSS instead of compiled Tailwind output (fixes #16)
  - **Breaking:** Grid and NProgress CSS are now separate optional imports (`@datum-cloud/datum-ui/grid`, `@datum-cloud/datum-ui/nprogress`)
  - **Breaking:** Requires Tailwind CSS v4.0.7+ (v4.2.1+ recommended)
  - Removed CSS compilation from build pipeline — raw CSS files are copied to dist
  - Embedded `@source` directive in shipped CSS for zero-config consumer class scanning
  - Pre-expanded grid system `@apply` directives into self-contained CSS
  - Eliminated duplicate Tailwind stylesheets that caused responsive utility conflicts

### Patch Changes

- 270228f: Fix npm publish lifecycle: restore workspace deps in postpublish instead of postpack so the stripped package.json is used during upload
- 270228f: Fix: republish with workspace dependencies correctly stripped
- dae5ade: Add peer dependency documentation to all component doc pages, fix incorrect dependency listings, and add lucide-react guidance to installation docs
- 270228f: Add package README with full component catalog and AI-friendly documentation, update all docs to show multi-package-manager install tabs

## 0.2.0-alpha.8

### Minor Changes

- 50ce0e8: Ship uncompiled CSS instead of compiled Tailwind output (fixes #16)
  - **Breaking:** Grid and NProgress CSS are now separate optional imports (`@datum-cloud/datum-ui/grid`, `@datum-cloud/datum-ui/nprogress`)
  - **Breaking:** Requires Tailwind CSS v4.0.7+ (v4.2.1+ recommended)
  - Removed CSS compilation from build pipeline — raw CSS files are copied to dist
  - Embedded `@source` directive in shipped CSS for zero-config consumer class scanning
  - Pre-expanded grid system `@apply` directives into self-contained CSS
  - Eliminated duplicate Tailwind stylesheets that caused responsive utility conflicts

## 0.2.0-alpha.7

### Patch Changes

- Fix npm publish lifecycle: restore workspace deps in postpublish instead of postpack so the stripped package.json is used during upload

## 0.2.0-alpha.6

### Patch Changes

- Fix: republish with workspace dependencies correctly stripped

## 0.2.0-alpha.5

### Minor Changes

- Overhaul CSS architecture: consumers now own their Tailwind setup. Remove DatumProvider in favor of direct ThemeProvider usage. Theme tokens moved from .theme-alpha scoping to :root/.dark. Remove tw-animate-css and tailwind-scrollbar-hide from package deps. Add ./styles export with "style" condition for PostCSS compatibility.

## 0.2.0-alpha.4

### Minor Changes

- Add per-component subpath exports so consumers only install peer deps for components they use (e.g. `@datum-cloud/datum-ui/button`). Includes 50 component entries, grouped exports for date-picker/map/dropzone/chart/form, and updated docs/storybook imports.

## 0.2.0-alpha.3

### Patch Changes

- Add package README with full component catalog and AI-friendly documentation, update all docs to show multi-package-manager install tabs

## 0.2.0-alpha.2

### Minor Changes

- d3a7f77: Add Typography component (Title, Text, Paragraph, Link, List, Blockquote, Code), Map docs and Storybook stories

## 0.2.0-alpha.1

### Patch Changes

- Add peer dependency documentation to all component doc pages, fix incorrect dependency listings, and add lucide-react guidance to installation docs

## 0.2.0-alpha.0

### Minor Changes

- Complete restructure of the datum-ui package from a flat component library into a scalable monorepo-based design system with a two-layer architecture (shadcn primitives + datum components), full test suite, Storybook explorer, and Fumadocs documentation site
