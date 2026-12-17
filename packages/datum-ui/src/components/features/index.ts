/**
 * Feature Components
 *
 * Complex, fully-customized components with significant business logic.
 */

export * from './app-navigation'
export * from './autocomplete'
export * from './autosearch'
export * from './avatar-stack'
export * from './calendar-date-picker'
export * from './code-editor'
export * from './data-table'
export * from './date-time'
export * from './date-time-picker'
export * from './dropdown'
export * from './dropzone'
export * from './empty-content'
export * from './file-input-button'
export * from './form'
export * from './grid'
export * from './grouped-table'
export * from './input-number'
export * from './input-with-addons'
export * from './loader-overlay'
export * from './logo'
export * from './more-actions'
export * from './multi-select'
export * from './nprogress'
export * from './page-title'
export * from './rich-text-editor'
export * from './sortable-list'
export * from './stepper'
export * from './tag-input'
export * from './task-queue'
export * from './time-picker'
export * from './time-range-picker'
export * from './toast'
export * from './transfer'

// Subpath-only feature (intentionally NOT in the root barrel):
//   ./picker  — the picker family (Picker.*, DateTimeRangePicker, TimeRangePicker,
//               DateTimePicker, TimePicker) overlaps by design with the standalone
//               ./date-time-picker, ./time-picker and (deprecated) ./time-range-picker
//               entries. Re-exporting it here would create ambiguous barrel names,
//               so it stays subpath-only. Import it via `@datum-cloud/datum-ui/picker`.
//   ./date-picker — thin compatibility alias for ./calendar-date-picker +
//               ./time-range-picker (both already in this barrel); subpath-only.
//   ./logs — compound Loki explorer plus helpers. Kept off this barrel so a
//               root `@datum-cloud/datum-ui` import does not pull Loki types or
//               explorer chrome. Import via `@datum-cloud/datum-ui/logs`.
//   ./assistant — same idea; import via `@datum-cloud/datum-ui/assistant`.
//   ./activity — Activity feed components, API client, hooks and helpers. Kept off this
//               barrel for the same reason; import via `@datum-cloud/datum-ui/activity`.
//   ./filter-builder — the rule-based Filter button and its rule helpers. Subpath-only
//               so its generic names (`FilterField`, `FilterRule`, `applyRules`) stay out
//               of the root barrel; import via `@datum-cloud/datum-ui/filter-builder`.
