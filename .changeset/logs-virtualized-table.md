---
"@datum-cloud/datum-ui": patch
---

The log explorer stays fast with thousands of rows. The table now renders only the rows near the view, so events, audit logs and Loki logs scroll, select and page smoothly however many are loaded. It needs `@tanstack/react-virtual`, which is already an optional peer dependency of the package: install it if your app uses `@datum-cloud/datum-ui/logs` and doesn't have it yet.

Nothing changes in the API. The header, column widths, selection, detail panel, Load more and the loading, empty and error states look and behave as before. The arrow keys and the detail panel's arrows now scroll the selected row into view, new Live rows no longer push the rows you are reading down the page unless you are at the top, and scrolling to the end loads one page at a time.

`Logs.Explorer` is now at most as tall as the viewport below its top, so on a page that scrolls its table scrolls inside it instead of growing the page. Give it a height or a `max-h-*` class to size it yourself (on `Events.Explorer` and `AuditLogs.Explorer`, through `explorer={{ className }}`).
